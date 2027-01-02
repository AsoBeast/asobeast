import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  assertStorefront,
  ChangeEventItem,
  ChangeField,
  ChangeOwner,
  ChangeTextComparison,
  ChangeTimeline,
  ChangeTimelineFilter,
  isChangeTextField,
} from '@asobeast/shared';
import { AlertsDispatcher } from '../alerts/alerts.dispatcher';
import { PrismaService } from '../prisma/prisma.service';
import { IconImageSource } from '../store-providers/icon-image.source';
import { readChangeDetail } from './change-detail';
import {
  type ChangeTextsMap,
  CHANGE_TEXT_SELECT,
  EMPTY_CHANGE_TEXTS,
  storedTextOf,
  textFieldChanges,
  toChangeTextComparison,
  writeChangeEvents,
} from './listing-texts';
import { priceCurrencies, pricedKey } from './price-currencies';
import {
  DetectedChange,
  DiffableChangeSnapshot,
  detectChanges,
  truncateChangeText,
} from './change-detector';
import {
  EVERY_LISTING,
  eventsIn,
  eventsOfMarket,
  HOME_EVENTS,
  listingMarket,
  storedMarket,
} from '../apps/listing';

const MAX_EVENTS = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

const EVENT_SELECT = {
  id: true,
  appId: true,
  country: true,
  localization: true,
  field: true,
  before: true,
  after: true,
  beforeTextId: true,
  afterTextId: true,
  detail: true,
  capturedAt: true,
  app: {
    select: { name: true, iconUrl: true, isCompetitor: true, country: true },
  },
} as const;

interface EventRow {
  id: string;
  appId: string;
  country: string | null;
  localization: string | null;
  field: string;
  before: string | null;
  after: string | null;
  beforeTextId?: string | null;
  afterTextId?: string | null;
  detail: unknown;
  capturedAt: Date;
  app: {
    name: string | null;
    iconUrl: string | null;
    isCompetitor: boolean;
    country: string;
  };
}

export interface CaptionChange {
  appId: string;
  listing: { home: string; market: string; localization: string | null };
  since: Date;
  before: string[];
  after: string[];
  added: string[];
  removed: string[];
}

const joined = (captions: string[]): string | null =>
  captions.length === 0 ? null : truncateChangeText(captions.join(' | '));

const toChangeEventItem = (event: EventRow): ChangeEventItem => {
  const detail = readChangeDetail(event.detail);
  const storedText = isChangeTextField(event.field)
    ? storedTextOf(event.beforeTextId, event.afterTextId)
    : undefined;
  return {
    id: event.id,
    appId: event.appId,
    appName: event.app.name,
    iconUrl: event.app.iconUrl,
    isCompetitor: event.app.isCompetitor,
    field: event.field as ChangeField,
    before: event.before,
    after: event.after,
    capturedAt: event.capturedAt.toISOString(),
    country: listingMarket(event.app.country, event.country),
    ...(detail ? { detail } : {}),
    ...(event.localization ? { localization: event.localization } : {}),
    ...(storedText ? { storedText } : {}),
  };
};

const ownedBy = (
  app: { id: string; competitors: ReadonlyArray<{ id: string }> },
  owner: ChangeOwner,
): string[] => {
  const competitors = app.competitors.map((competitor) => competitor.id);
  switch (owner) {
    case 'yours':
      return [app.id];
    case 'competitors':
      return competitors;
    case 'all':
      return [app.id, ...competitors];
  }
};

@Injectable()
export class ChangesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertsDispatcher,
    private readonly icons: IconImageSource,
  ) {}

  async text(appId: string, eventId: string): Promise<ChangeTextComparison> {
    const { app } = await this.marketOf(appId);
    const event = await this.prisma.changeEvent.findFirst({
      where: {
        id: eventId,
        appId: { in: ownedBy(app, 'all') },
        ...EVERY_LISTING,
      },
      select: CHANGE_TEXT_SELECT,
    });
    return toChangeTextComparison(eventId, event);
  }

  async timeline(
    appId: string,
    days: number,
    country?: string,
    { owner = 'all', fields = [] }: ChangeTimelineFilter = {},
  ): Promise<ChangeTimeline> {
    const { app, market } = await this.marketOf(appId, country);
    const cutoff = new Date(Date.now() - days * DAY_MS);

    const events = await this.prisma.changeEvent.findMany({
      where: {
        appId: { in: ownedBy(app, owner) },
        ...(fields.length > 0 ? { field: { in: fields } } : {}),
        ...eventsOfMarket(app.country, market),
        capturedAt: { gte: cutoff },
      },
      orderBy: { capturedAt: 'desc' },
      take: MAX_EVENTS,
      select: EVENT_SELECT,
    });

    return { events: await this.toItems(events) };
  }

  async between(
    appId: string,
    from: Date,
    to: Date,
    country?: string,
  ): Promise<ChangeEventItem[]> {
    const { app, market } = await this.marketOf(appId, country);

    const events = await this.prisma.changeEvent.findMany({
      where: {
        appId: app.id,
        ...eventsOfMarket(app.country, market),
        capturedAt: {
          gte: from,
          lt: new Date(to.getTime() + DAY_MS),
        },
      },
      orderBy: { capturedAt: 'desc' },
      take: MAX_EVENTS,
      select: EVENT_SELECT,
    });

    return this.toItems(events);
  }

  private async marketOf(appId: string, country?: string) {
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: {
        id: true,
        country: true,
        store: true,
        competitors: { select: { id: true } },
      },
    });
    if (!app) {
      throw new NotFoundException(`App ${appId} not found`);
    }
    const market = country ?? app.country;
    if (market !== app.country) {
      assertStorefront(app.store, market);
    }
    return { app, market };
  }

  async recent(limit: number): Promise<ChangeTimeline> {
    const apps = await this.prisma.app.findMany({
      select: { id: true },
    });

    const events = await this.prisma.changeEvent.findMany({
      where: { appId: { in: apps.map((app) => app.id) }, ...HOME_EVENTS },
      orderBy: { capturedAt: 'desc' },
      take: limit,
      select: EVENT_SELECT,
    });

    return { events: await this.toItems(events) };
  }
  private async toItems(events: EventRow[]): Promise<ChangeEventItem[]> {
    const currencies = await priceCurrencies(this.prisma, events);
    return events.map((event) => {
      const item = toChangeEventItem(event);
      return event.field === 'price'
        ? { ...item, currency: currencies.get(pricedKey(event)) ?? null }
        : item;
    });
  }

  async recordMarketRefresh(
    appId: string,
    listing: { home: string; market: string; localization?: string | null },
    prev: DiffableChangeSnapshot | null,
    next: DiffableChangeSnapshot,
  ): Promise<DetectedChange[]> {
    const changes = await this.withVerifiedIcons(
      prev,
      next,
      detectChanges(prev, next),
    );
    if (changes.length === 0) {
      return changes;
    }
    const texts = textFieldChanges(prev, next, changes);
    const country = storedMarket(listing.home, listing.market);
    const localization = listing.localization ?? null;
    await this.prisma.withTransaction((tx) =>
      writeChangeEvents(tx, appId, changes, {
        texts,
        scope: { country, localization },
      }),
    );
    return changes;
  }

  async recordRefresh(
    appId: string,
    prev: DiffableChangeSnapshot | null,
    next: DiffableChangeSnapshot,
  ): Promise<DetectedChange[]> {
    const changes = await this.withVerifiedIcons(
      prev,
      next,
      detectChanges(prev, next),
    );
    if (changes.length > 0) {
      await this.persist(appId, changes, textFieldChanges(prev, next, changes));
    }
    return changes;
  }

  private async withVerifiedIcons(
    prev: DiffableChangeSnapshot | null,
    next: DiffableChangeSnapshot,
    changes: DetectedChange[],
  ): Promise<DetectedChange[]> {
    if (!prev || !changes.some((change) => change.field === 'icon')) {
      return changes;
    }
    const same = await this.icons.compare(prev.iconUrl, next.iconUrl);
    return same === true
      ? changes.filter((change) => change.field !== 'icon')
      : changes;
  }

  async recordExtractChanges(
    tx: Prisma.TransactionClient,
    appId: string,
    listing: { home: string; market: string },
    changes: DetectedChange[],
  ): Promise<DetectedChange[]> {
    if (changes.length === 0) {
      return [];
    }
    await writeChangeEvents(tx, appId, changes, {
      texts: EMPTY_CHANGE_TEXTS,
      scope: {
        country: storedMarket(listing.home, listing.market),
        localization: null,
      },
    });
    return changes;
  }

  async recordCaptionChange(change: CaptionChange): Promise<void> {
    const recorded = await this.prisma.changeEvent.findFirst({
      where: {
        appId: change.appId,
        ...eventsIn(
          change.listing.home,
          change.listing.market,
          change.listing.localization,
        ),
        field: 'screenshotCaptions',
        capturedAt: change.since,
      },
      select: { id: true },
    });
    if (recorded) {
      return;
    }
    const caption: DetectedChange = {
      field: 'screenshotCaptions',
      before: joined(change.before),
      after: joined(change.after),
      detail: {
        kind: 'captions',
        added: change.added,
        removed: change.removed,
      },
    };
    const country = storedMarket(change.listing.home, change.listing.market);
    const localization = change.listing.localization;
    if (country === null && localization === null) {
      await this.persist(
        change.appId,
        [caption],
        EMPTY_CHANGE_TEXTS,
        change.since,
      );
      return;
    }
    await this.prisma.withTransaction((tx) =>
      writeChangeEvents(tx, change.appId, [caption], {
        texts: EMPTY_CHANGE_TEXTS,
        scope: { country, localization, capturedAt: change.since },
      }),
    );
  }

  private async persist(
    appId: string,
    changes: DetectedChange[],
    texts: ChangeTextsMap,
    capturedAt?: Date,
  ): Promise<void> {
    await this.prisma.withTransaction((tx) =>
      writeChangeEvents(tx, appId, changes, {
        texts,
        scope: capturedAt ? { capturedAt } : {},
      }),
    );

    const app = await this.prisma.app.findUnique({
      where: { id: appId },
      select: { name: true, isCompetitor: true },
    });
    await this.alerts.dispatch({
      event: 'metadata.changed',
      occurredAt: new Date().toISOString(),
      app: {
        id: appId,
        name: app?.name ?? null,
        isCompetitor: app?.isCompetitor ?? false,
      },
      changes: changes.map(({ field, before, after }) => ({
        field,
        before,
        after,
      })),
    });
  }
}
