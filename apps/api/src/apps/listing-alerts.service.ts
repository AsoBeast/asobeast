import { Injectable } from '@nestjs/common';
import type { App, Prisma } from '@prisma/client';
import {
  utcDayOf,
  type ActionRule,
  type ActionStatus,
  type AlertPayload,
  type FallenMarketRating,
  type Store,
} from '@asobeast/shared';
import { identityOf, withAppIdentity } from '../alerts/alert-app-identities';
import { AlertOutbox } from '../alerts/alert-outbox';
import {
  dailyRatingCounts,
  judgeRatingSpike,
  ratingSpikeHistoryFrom,
} from '../competitors/competitor-rating-spike';
import { utcDay } from '../rankings/rankings.support';
import {
  delistedPayload,
  ratingDroppedPayload,
  ratingSpikePayload,
  unlistedMarketPayload,
  type ListingAlertApp,
} from './listing-alert-payloads';
import {
  HOME_LISTING,
  listingIn,
  NEWEST_FIRST,
  OTHER_MARKET_LISTINGS,
} from './listing';
import {
  newMeasuredRatingDrop,
  RATING_DROP_HISTORY_DAYS,
  type RatingDrop,
} from './rating-drop';
import {
  dropRelease,
  fallenMarkets,
  releaseDayOf,
} from './release-attribution';

const DAY_MS = 86_400_000;
const RATING_DECLINE_RULE: ActionRule = 'reviews.investigate_rating_decline';
const OPEN_ACTION: ActionStatus = 'OPEN';

export interface RatedListingApp extends ListingAlertApp {
  store: Store;
  iconUrl: string | null;
}

async function wasListedIn(
  tx: Prisma.TransactionClient,
  app: App,
  market: string,
): Promise<boolean> {
  const listing = await tx.appSnapshot.findFirst({
    where: { appId: app.id, ...listingIn(app.country, market) },
    select: { id: true },
  });
  return listing !== null;
}

function ratedHistory(
  tx: Prisma.TransactionClient,
  appId: string,
  capturedAt: Date,
) {
  return tx.appSnapshot.findMany({
    where: {
      appId,
      ...HOME_LISTING,
      capturedAt: {
        gte: new Date(capturedAt.getTime() - RATING_DROP_HISTORY_DAYS * DAY_MS),
        lte: capturedAt,
      },
    },
    orderBy: NEWEST_FIRST,
    select: {
      capturedAt: true,
      ratingAvg: true,
      ratingCount: true,
      version: true,
      storeUpdatedAt: true,
    },
  });
}

function ratingCounts(
  tx: Prisma.TransactionClient,
  appId: string,
  capturedAt: Date,
) {
  return tx.appSnapshot.findMany({
    where: {
      appId,
      ...HOME_LISTING,
      capturedAt: {
        gte: utcDay(ratingSpikeHistoryFrom(utcDayOf(capturedAt))),
        lte: capturedAt,
      },
    },
    select: { ratingCount: true, capturedAt: true },
  });
}

function marketRatings(
  tx: Prisma.TransactionClient,
  appId: string,
  capturedAt: Date,
) {
  return tx.appSnapshot.findMany({
    where: {
      appId,
      ...OTHER_MARKET_LISTINGS,
      capturedAt: {
        gte: new Date(capturedAt.getTime() - RATING_DROP_HISTORY_DAYS * DAY_MS),
        lte: capturedAt,
      },
    },
    select: {
      country: true,
      capturedAt: true,
      ratingAvg: true,
      ratingCount: true,
    },
  });
}

async function marketsBehind(
  tx: Prisma.TransactionClient,
  app: RatedListingApp,
  drop: RatingDrop,
  capturedAt: Date,
): Promise<FallenMarketRating[]> {
  if (app.store !== 'APP_STORE') return [];
  const rows = await marketRatings(tx, app.id, capturedAt);
  return fallenMarkets(
    rows.flatMap(({ country, ...rating }) =>
      country === null ? [] : [{ country, ...rating }],
    ),
    { since: new Date(`${drop.fromDate}T00:00:00.000Z`), now: capturedAt },
  );
}

function keywordsIn(
  tx: Prisma.TransactionClient,
  app: App,
  market: string,
): Promise<number> {
  return tx.trackedKeyword.count({
    where: {
      appId: app.primaryAppId ?? app.id,
      active: true,
      keyword: { is: { country: market } },
    },
  });
}

@Injectable()
export class ListingAlerts {
  constructor(private readonly outbox: AlertOutbox) {}

  recordRatingDrop(
    tx: Prisma.TransactionClient,
    app: RatedListingApp,
    capturedAt: Date,
  ): Promise<void> {
    return this.outbox.record(tx, `the rating drop of app ${app.id}`, () =>
      this.dropOf(tx, app, capturedAt),
    );
  }

  recordRatingSpike(
    tx: Prisma.TransactionClient,
    app: RatedListingApp,
    capturedAt: Date,
  ): Promise<void> {
    return this.outbox.record(tx, `the rating jump of app ${app.id}`, () =>
      this.spikeOf(tx, app, capturedAt),
    );
  }

  recordLoss(
    tx: Prisma.TransactionClient,
    app: App,
    market: string,
    lostAt: Date,
  ): Promise<void> {
    return this.outbox.record(
      tx,
      `the listing loss of app ${app.id} in ${market}`,
      () => this.lossOf(tx, app, market, lostAt),
    );
  }

  private async lossOf(
    tx: Prisma.TransactionClient,
    app: App,
    market: string,
    lostAt: Date,
  ): Promise<AlertPayload | null> {
    if (market === app.country) {
      return withAppIdentity(delistedPayload(app, lostAt), identityOf(app));
    }
    if (!(await wasListedIn(tx, app, market))) return null;
    return withAppIdentity(
      unlistedMarketPayload(
        app,
        market,
        await keywordsIn(tx, app, market),
        lostAt,
      ),
      identityOf(app),
    );
  }

  private async spikeOf(
    tx: Prisma.TransactionClient,
    app: RatedListingApp,
    capturedAt: Date,
  ): Promise<AlertPayload | null> {
    const counts = dailyRatingCounts(
      await ratingCounts(tx, app.id, capturedAt),
    );
    const spike = judgeRatingSpike(counts, utcDayOf(capturedAt));
    return spike
      ? withAppIdentity(
          ratingSpikePayload(app, spike, capturedAt),
          identityOf(app),
        )
      : null;
  }

  private async dropOf(
    tx: Prisma.TransactionClient,
    app: RatedListingApp,
    capturedAt: Date,
  ): Promise<AlertPayload | null> {
    const history = await ratedHistory(tx, app.id, capturedAt);
    const measured = newMeasuredRatingDrop(history);
    if (!measured) return null;
    const { drop } = measured;
    const release = dropRelease(history, measured);
    const markets = await marketsBehind(tx, app, drop, capturedAt);
    const action = await tx.actionItem.findFirst({
      where: { appId: app.id, rule: RATING_DECLINE_RULE, status: OPEN_ACTION },
      select: { id: true },
    });
    return withAppIdentity(
      ratingDroppedPayload(
        app,
        {
          ...drop,
          ...(release ? { release: releaseDayOf(release) } : {}),
          ...(markets.length > 0 ? { markets } : {}),
        },
        action?.id ?? null,
        capturedAt,
      ),
      identityOf(app),
    );
  }
}
