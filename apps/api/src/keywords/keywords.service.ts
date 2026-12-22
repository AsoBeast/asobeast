import { Injectable, NotFoundException } from '@nestjs/common';
import { KeywordSource, Store } from '@prisma/client';
import {
  assertStorefront,
  KeywordClass,
  KeywordComparison,
  KeywordCountrySummary,
  KeywordSort,
  KeywordUpdateRequest,
  normalizeText,
  TrackedKeywordItem,
  utcDayOf,
} from '@asobeast/shared';
import { QuotaService } from '../auth/quota.service';
import { PrismaService } from '../prisma/prisma.service';
import { classifyBuckets } from './buckets';
import {
  ListingVerdicts,
  trackedKeywordClasses,
  trackedListingVerdicts,
} from './keyword-classes';
import { FirstPositionChecks } from './first-position-checks';
import { KeywordTracker, keywordRows } from './keyword-tracker';
import {
  isGap,
  latestPositions,
  positionKey,
  sortComparison,
  uncheckedApps,
} from './keyword-gaps';
import { sortTracked } from './keyword-sort';
import { loadSerpDays } from './keyword-serp-days';
import { competitorsInTop10 } from './keyword-rivals';
import { loadTopAppRows, topAppsByKeyword } from './keyword-top-apps';
import { volatilities } from './keyword-volatility';
import { retainedPositionFacts } from './keyword-position-facts';
import { withTrackedRivalNames } from './keyword-class';
import { toTrackedKeywordItem } from './keywords.mapper';
import { listingFacts } from './listing-facts';
import { seedCandidates } from './listing-seed';
import { listingTexts } from './listing-texts';
import { untrackKeywords } from './listing-targets/listing-target-cleanup';
import { MarketListingRequests } from './market-listing.requests';
import { playAcquisitions } from './play-acquisitions';
import { ensureApp, normalizeKeyword, trackedArgs } from './keywords.support';
import { withNewestMetrics } from './newest-metrics';
import { withRankingHistories } from './ranking-history';

@Injectable()
export class KeywordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tracker: KeywordTracker,
    private readonly quota: QuotaService,
    private readonly listings: MarketListingRequests,
    private readonly checks: FirstPositionChecks,
  ) {}

  async keywordClasses(
    appId: string,
    country?: string,
  ): Promise<ReadonlyMap<string, KeywordClass | undefined>> {
    const app = await ensureApp(this.prisma, appId);
    return trackedKeywordClasses(this.prisma, app, country);
  }

  async listingVerdicts(appId: string): Promise<ListingVerdicts> {
    const app = await ensureApp(this.prisma, appId);
    return trackedListingVerdicts(this.prisma, app);
  }

  async listTracked(
    appId: string,
    sort?: KeywordSort,
    country?: string,
    options: {
      holdFacts?: boolean;
      competitorFacts?: boolean;
      coverageFacts?: boolean;
      listingMarks?: boolean;
      brandFacts?: boolean;
      topApps?: boolean;
    } = {},
  ): Promise<TrackedKeywordItem[]> {
    const app = await ensureApp(this.prisma, appId);
    const rows = await withRankingHistories(
      this.prisma,
      appId,
      await withNewestMetrics(
        this.prisma,
        await this.prisma.trackedKeyword.findMany({
          where: {
            appId,
            ...(country ? { keyword: { is: { country } } } : {}),
          },
          ...trackedArgs(),
        }),
      ),
    );
    const keywordIds = rows.map((row) => row.keywordId);
    const today = utcDayOf(new Date());
    const [facts, serpDays, hold, acquisitions, competitors, topAppRows] =
      await Promise.all([
        listingFacts(
          this.prisma,
          app,
          [...new Set(rows.map((row) => row.keyword.country))],
          {
            coverage: options.coverageFacts,
            marks: options.listingMarks,
            brand: options.brandFacts,
          },
        ),
        loadSerpDays(this.prisma, keywordIds),
        options.holdFacts
          ? retainedPositionFacts(this.prisma, appId, keywordIds)
          : Promise.resolve(null),
        app.store === Store.GOOGLE_PLAY
          ? playAcquisitions(
              this.prisma,
              appId,
              rows.map((row) => row.keyword.text),
            )
          : null,
        options.competitorFacts || options.topApps
          ? this.competitorStoreAppIds(appId)
          : null,
        options.topApps ? loadTopAppRows(this.prisma, keywordIds, today) : null,
      ]);
    const volatility = volatilities(serpDays);
    const rivals =
      options.competitorFacts && competitors
        ? competitorsInTop10(serpDays, competitors, today)
        : null;
    const topApps = topAppRows
      ? topAppsByKeyword(topAppRows, {
          own: app.storeAppId,
          competitors: competitors ?? new Set(),
        })
      : null;
    return sortTracked(
      classifyBuckets(
        withTrackedRivalNames(
          rows.map((row) => ({
            ...toTrackedKeywordItem(
              row,
              facts,
              volatility.get(row.keywordId) ?? null,
              hold ? (hold.get(row.keywordId) ?? null) : undefined,
            ),
            ...(acquisitions
              ? {
                  playAcquisitions:
                    acquisitions.get(normalizeText(row.keyword.text)) ?? null,
                }
              : {}),
            ...(rivals
              ? { competitorsInTop10: rivals.get(row.keywordId) ?? null }
              : {}),
            ...(topApps ? { topApps: topApps.get(row.keywordId) ?? null } : {}),
          })),
        ),
      ),
      sort,
    );
  }

  private async competitorStoreAppIds(appId: string): Promise<Set<string>> {
    const rows = await this.prisma.app.findMany({
      where: { primaryAppId: appId, isCompetitor: true },
      select: { storeAppId: true },
    });
    return new Set(rows.map((row) => row.storeAppId));
  }

  async keywordCountries(appId: string): Promise<KeywordCountrySummary[]> {
    const app = await ensureApp(this.prisma, appId);
    const rows = await this.prisma.trackedKeyword.findMany({
      where: { appId },
      select: { keyword: { select: { country: true } } },
    });

    const counts = new Map<string, number>([[app.country, 0]]);
    for (const row of rows) {
      const country = row.keyword.country;
      counts.set(country, (counts.get(country) ?? 0) + 1);
    }

    return [...counts.entries()]
      .map(([country, keywordCount]) => ({ country, keywordCount }))
      .sort((a, b) => {
        if (a.country === app.country) return -1;
        if (b.country === app.country) return 1;
        return b.keywordCount - a.keywordCount;
      });
  }

  async compare(appId: string, onlyGaps: boolean): Promise<KeywordComparison> {
    await ensureApp(this.prisma, appId);

    const competitors = await this.prisma.app.findMany({
      where: { primaryAppId: appId },
      select: { id: true, name: true },
      orderBy: { createdAt: 'asc' },
    });

    const tracked = await this.prisma.trackedKeyword.findMany({
      where: { appId, active: true },
      orderBy: { createdAt: 'asc' },
      select: {
        keywordId: true,
        keyword: {
          select: {
            text: true,
            country: true,
            metrics: {
              orderBy: { date: 'desc' },
              take: 1,
              select: { traffic: true, difficulty: true },
            },
          },
        },
      },
    });

    const appIds = [appId, ...competitors.map((competitor) => competitor.id)];
    const latest = await latestPositions(
      this.prisma,
      appIds,
      tracked.map((row) => row.keywordId),
    );

    const rows = tracked.map((row) => {
      const you = latest.get(positionKey(appId, row.keywordId)) ?? null;
      const positions: Record<string, number | null> = {};
      for (const competitor of competitors) {
        positions[competitor.id] =
          latest.get(positionKey(competitor.id, row.keywordId)) ?? null;
      }
      const metric = row.keyword.metrics[0] ?? null;
      return {
        keywordId: row.keywordId,
        text: row.keyword.text,
        country: row.keyword.country,
        traffic: metric?.traffic ?? null,
        difficulty: metric?.difficulty ?? null,
        you,
        positions,
        gap: isGap(you, positions),
        unchecked: uncheckedApps(latest, appIds, row.keywordId),
      };
    });

    const filtered = onlyGaps ? rows.filter((row) => row.gap) : rows;
    return { competitors, rows: sortComparison(filtered) };
  }

  async addManual(
    appId: string,
    rawKeywords: string[],
    country?: string,
  ): Promise<TrackedKeywordItem[]> {
    const app = await ensureApp(this.prisma, appId);
    const market = country ?? app.country;
    assertStorefront(app.store, market);
    const texts = new Set(rawKeywords.map((raw) => normalizeKeyword(raw)));

    const keywordIds = await this.tracker.keywordIdsFor(
      [...texts],
      app.store,
      market,
    );
    const alreadyActive = await this.activeKeywordIds(appId, keywordIds);

    await this.quota.admitKeywordMarkets(async (tx) => {
      for (const keywordId of keywordIds) {
        await this.tracker.track(
          tx,
          { appId, keywordId, source: 'MANUAL', active: true },
          { active: true },
        );
      }
      await this.tracker.claimForManual(tx, appId, keywordIds);
    });

    await this.checks.schedule(
      appId,
      keywordIds.filter((keywordId) => !alreadyActive.has(keywordId)),
    );
    for (const keywordId of keywordIds) {
      await this.tracker.enqueueFirstScore(keywordId, app);
    }
    await this.listings.request(app, market);

    return this.listTracked(appId, undefined, market);
  }

  private async activeKeywordIds(
    appId: string,
    keywordIds: string[],
  ): Promise<Set<string>> {
    const rows = await this.prisma.trackedKeyword.findMany({
      where: { appId, active: true, keywordId: { in: keywordIds } },
      select: { keywordId: true },
    });
    return new Set(rows.map((row) => row.keywordId));
  }

  async updateKeyword(
    appId: string,
    keywordId: string,
    data: KeywordUpdateRequest,
  ): Promise<TrackedKeywordItem> {
    const app = await ensureApp(this.prisma, appId);
    const keyword = await this.ensureTracked(appId, keywordId);
    if (data.active === true) {
      assertStorefront(keyword.store, keyword.country);
    }
    const update = {
      ...(data.active === undefined ? {} : { active: data.active }),
      ...(data.relevance === undefined ? {} : { relevance: data.relevance }),
      ...(data.tags === undefined ? {} : { tags: data.tags }),
      ...(data.note === undefined ? {} : { note: data.note }),
      ...(data.keywordClass === undefined
        ? {}
        : { keywordClass: data.keywordClass }),
    };
    if (data.active === true) {
      await this.quota.admitKeywordMarkets(async (tx) => {
        await tx.trackedKeyword.update({
          where: { appId_keywordId: { appId, keywordId } },
          data: update,
        });
        await this.tracker.claimForManual(tx, appId, [keywordId]);
      });
      if (!keyword.active) await this.checks.schedule(appId, [keywordId]);
      await this.listings.request(app, keyword.country);
    } else {
      await this.prisma.trackedKeyword.update({
        where: { appId_keywordId: { appId, keywordId } },
        data: update,
      });
    }
    return this.getTrackedItem(appId, keywordId);
  }

  async remove(appId: string, keywordId: string): Promise<void> {
    await ensureApp(this.prisma, appId);
    const { text, country } = await this.ensureTracked(appId, keywordId);
    await untrackKeywords(this.prisma, appId, [{ keywordId, text, country }]);
  }

  async trackFromSnapshot(appId: string): Promise<string[]> {
    const synced = await this.trackSnapshotCandidates(appId);
    return synced?.tracked.map(({ keywordId }) => keywordId) ?? [];
  }

  async syncFromLaterSnapshot(appId: string): Promise<void> {
    const synced = await this.trackSnapshotCandidates(appId);
    if (!synced) return;
    try {
      await this.checks.schedule(appId, synced.added);
    } catch (error: unknown) {
      await this.prisma.trackedKeyword.deleteMany({
        where: { appId, keywordId: { in: synced.added } },
      });
      throw error;
    }
    await this.enqueueSnapshotScores(synced);
  }

  private async enqueueSnapshotScores({
    app,
    tracked,
  }: SnapshotSync): Promise<void> {
    for (const row of tracked) {
      await this.tracker.enqueueFirstScore(row.keywordId, app);
    }
  }

  private async trackSnapshotCandidates(
    appId: string,
  ): Promise<SnapshotSync | null> {
    const app = await this.prisma.app.findUnique({
      where: { id: appId },
      select: {
        id: true,
        workspaceId: true,
        store: true,
        country: true,
        defaultLocalization: true,
        isCompetitor: true,
      },
    });
    if (!app || app.isCompetitor) {
      return null;
    }

    const listings = await listingTexts(this.prisma, app);
    if (listings.length === 0) {
      return null;
    }

    const candidates = seedCandidates(app.store, listings);

    await this.prisma.keyword.createMany({
      data: keywordRows(
        candidates.map((candidate) => candidate.text),
        app.store,
        app.country,
      ),
      skipDuplicates: true,
    });

    const keywords = await this.prisma.keyword.findMany({
      where: {
        store: app.store,
        country: app.country,
        text: { in: candidates.map((candidate) => candidate.text) },
      },
      select: { id: true, text: true },
    });
    const keywordIdByText = new Map(
      keywords.map((keyword) => [keyword.text, keyword.id]),
    );

    const tracked = candidates.flatMap((candidate) => {
      const keywordId = keywordIdByText.get(candidate.text);
      return keywordId
        ? [
            {
              appId: app.id,
              keywordId,
              source: candidate.source,
              active: true,
            },
          ]
        : [];
    });

    const existing = await this.prisma.trackedKeyword.findMany({
      where: {
        appId: app.id,
        keywordId: { in: tracked.map((row) => row.keywordId) },
      },
      select: { keywordId: true },
    });
    await this.prisma.trackedKeyword.createMany({
      data: tracked,
      skipDuplicates: true,
    });
    await this.claimForSnapshot(app.id, tracked);

    const before = new Set(existing.map((row) => row.keywordId));
    return {
      app,
      tracked,
      added: tracked
        .map((row) => row.keywordId)
        .filter((keywordId) => !before.has(keywordId)),
    };
  }

  private async claimForSnapshot(
    appId: string,
    tracked: { keywordId: string; source: KeywordSource }[],
  ): Promise<void> {
    for (const source of new Set(tracked.map((row) => row.source))) {
      await this.prisma.trackedKeyword.updateMany({
        where: {
          appId,
          source: 'KEYWORD_FIELD',
          keywordId: {
            in: tracked
              .filter((row) => row.source === source)
              .map((row) => row.keywordId),
          },
        },
        data: { source },
      });
    }
  }

  private async ensureTracked(
    appId: string,
    keywordId: string,
  ): Promise<{ store: Store; country: string; text: string; active: boolean }> {
    const tracked = await this.prisma.trackedKeyword.findUnique({
      where: { appId_keywordId: { appId, keywordId } },
      select: {
        active: true,
        keyword: { select: { store: true, country: true, text: true } },
      },
    });
    if (!tracked) {
      throw new NotFoundException(`Keyword ${keywordId} is not tracked`);
    }
    return { ...tracked.keyword, active: tracked.active };
  }

  private async getTrackedItem(
    appId: string,
    keywordId: string,
  ): Promise<TrackedKeywordItem> {
    const item = (
      await this.listTracked(appId, undefined, undefined, { brandFacts: true })
    ).find((tracked) => tracked.keywordId === keywordId);
    if (!item) {
      throw new NotFoundException(`Keyword ${keywordId} is not tracked`);
    }
    return item;
  }
}

interface SnapshotSync {
  app: { store: Store; workspaceId: string };
  tracked: { keywordId: string }[];
  added: string[];
}
