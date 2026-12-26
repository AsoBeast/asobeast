import { BadRequestException, Injectable } from '@nestjs/common';
import {
  assertStorefront,
  KEYWORD_TAGS_MAX,
  KeywordBulkRequest,
  KeywordBulkResult,
} from '@asobeast/shared';
import { QuotaService } from '../auth/quota.service';
import { PrismaService } from '../prisma/prisma.service';
import { FirstPositionChecks } from './first-position-checks';
import { KeywordTracker } from './keyword-tracker';
import { untrackKeywords } from './listing-targets/listing-target-cleanup';
import { ensureApp, KeywordApp } from './keywords.support';
import { MarketListingRequests } from './market-listing.requests';

interface TrackedRow {
  keywordId: string;
  active: boolean;
  keyword: { store: KeywordApp['store']; country: string; text: string };
}

const idsOf = (rows: readonly Pick<TrackedRow, 'keywordId'>[]): string[] =>
  rows.map((row) => row.keywordId);

@Injectable()
export class KeywordBulkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly quota: QuotaService,
    private readonly tracker: KeywordTracker,
    private readonly listings: MarketListingRequests,
    private readonly checks: FirstPositionChecks,
  ) {}

  async apply(
    appId: string,
    request: KeywordBulkRequest,
  ): Promise<KeywordBulkResult> {
    const app = await ensureApp(this.prisma, appId);
    const requested = [...new Set(request.keywordIds)];
    const tracked = await this.prisma.trackedKeyword.findMany({
      where: { appId, keywordId: { in: requested } },
      select: {
        keywordId: true,
        active: true,
        keyword: { select: { store: true, country: true, text: true } },
      },
    });
    const found = new Set(idsOf(tracked));
    const changed = await this.write(app, request, tracked);
    return {
      action: request.action,
      requested: requested.length,
      changed,
      unchanged: tracked.length - changed,
      missing: requested.filter((keywordId) => !found.has(keywordId)),
    };
  }

  private write(
    app: KeywordApp,
    { action, tag }: KeywordBulkRequest,
    tracked: readonly TrackedRow[],
  ): Promise<number> {
    if (action === 'pause') return this.pause(app.id, tracked);
    if (action === 'untrack') return this.untrack(app.id, tracked);
    if (action === 'resume') return this.resume(app, tracked);
    if (!tag) throw new BadRequestException(`${action} needs a tag`);
    return action === 'tag'
      ? this.addTag(app.id, tracked, tag)
      : this.removeTag(app.id, tracked, tag);
  }

  private addTag(
    appId: string,
    tracked: readonly TrackedRow[],
    tag: string,
  ): Promise<number> {
    return this.prisma.$executeRaw`
      UPDATE "TrackedKeyword"
      SET "tags" = array_append("tags", ${tag})
      WHERE "appId" = ${appId}
        AND "keywordId" = ANY(${idsOf(tracked)})
        AND NOT ${tag} = ANY("tags")
        AND cardinality("tags") < ${KEYWORD_TAGS_MAX}`;
  }

  private removeTag(
    appId: string,
    tracked: readonly TrackedRow[],
    tag: string,
  ): Promise<number> {
    return this.prisma.$executeRaw`
      UPDATE "TrackedKeyword"
      SET "tags" = array_remove("tags", ${tag})
      WHERE "appId" = ${appId}
        AND "keywordId" = ANY(${idsOf(tracked)})
        AND ${tag} = ANY("tags")`;
  }

  private async pause(
    appId: string,
    tracked: readonly TrackedRow[],
  ): Promise<number> {
    const { count } = await this.prisma.trackedKeyword.updateMany({
      where: { appId, active: true, keywordId: { in: idsOf(tracked) } },
      data: { active: false },
    });
    return count;
  }

  private untrack(
    appId: string,
    tracked: readonly TrackedRow[],
  ): Promise<number> {
    return untrackKeywords(
      this.prisma,
      appId,
      tracked.map(({ keywordId, keyword }) => ({
        keywordId,
        text: keyword.text,
        country: keyword.country,
      })),
    );
  }

  private async resume(
    app: KeywordApp,
    tracked: readonly TrackedRow[],
  ): Promise<number> {
    const paused = tracked.filter((row) => !row.active);
    if (paused.length === 0) return 0;
    for (const { keyword } of paused) {
      assertStorefront(keyword.store, keyword.country);
    }
    const resumedIds = await this.quota.admitKeywordMarkets(async (tx) => {
      const stillPaused = idsOf(
        await tx.trackedKeyword.findMany({
          where: {
            appId: app.id,
            active: false,
            keywordId: { in: idsOf(paused) },
          },
          select: { keywordId: true },
        }),
      );
      await tx.trackedKeyword.updateMany({
        where: { appId: app.id, keywordId: { in: stillPaused } },
        data: { active: true },
      });
      await this.tracker.claimForManual(tx, app.id, stillPaused);
      return stillPaused;
    });
    if (resumedIds.length === 0) return 0;
    const resumed = new Set(resumedIds);
    await this.checks.schedule(app.id, resumedIds);
    for (const market of new Set(
      paused
        .filter((row) => resumed.has(row.keywordId))
        .map(({ keyword }) => keyword.country),
    )) {
      await this.listings.request(app, market);
    }
    return resumedIds.length;
  }
}
