import { Injectable, Logger } from '@nestjs/common';
import { Store } from '@prisma/client';
import { KeywordScope, RANK_DEPTH, SERP_CAPTURE_DEPTH } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { ImplausibleResultError } from '../store-providers/errors';
import {
  askAgainWhileEmpty,
  confirmEmptyAnswer,
  EMPTY_ANSWER_RETRIES,
  isImplausiblyEmpty,
  settleOnLastAttempt,
} from '../store-providers/result-plausibility';
import { StoreProviderRegistry } from '../store-providers/store-provider.registry';
import { SearchItem } from '../store-providers/types';
import { toDateKey, utcToday } from './rankings.support';

export interface SerpAnswer {
  results: SearchItem[];
  resultCount: number | null;
}

export interface SerpEntryRow {
  keywordId: string;
  date: Date;
  position: number;
  storeAppId: string;
  title: string;
  developer: string | null;
  iconUrl: string | null;
  ratingAvg: number | null;
  ratingCount: number | null;
  shortDescription: string | null;
}

export function positionsByStoreAppId(
  results: readonly SearchItem[],
): Map<string, number> {
  const positions = new Map<string, number>();
  results.forEach((item, index) => {
    if (!positions.has(item.storeAppId)) {
      positions.set(item.storeAppId, index + 1);
    }
  });
  return positions;
}

export const RECHECK_MAX_POSITION = RANK_DEPTH / 2;

export interface PreviouslyRanked {
  storeAppId: string;
  previousPosition: number | null;
}

export const recheckCandidates = (
  apps: Iterable<PreviouslyRanked>,
): Set<string> =>
  new Set(
    [...apps]
      .filter(
        ({ previousPosition }) =>
          previousPosition !== null && previousPosition <= RECHECK_MAX_POSITION,
      )
      .map(({ storeAppId }) => storeAppId),
  );

export function missingFrom(
  results: readonly SearchItem[],
  expected: Iterable<string>,
): string[] {
  const listed = new Set(results.map(({ storeAppId }) => storeAppId));
  return [...expected].filter((storeAppId) => !listed.has(storeAppId));
}

const NOTHING_EXPECTED: ReadonlySet<string> = new Set();

export const reachedDepth = (results: readonly SearchItem[]): number =>
  results.length === 0 ? RANK_DEPTH : Math.min(results.length, RANK_DEPTH);

const answerOf = (results: SearchItem[]): SerpAnswer => ({
  results,
  resultCount: results.length,
});

export function serpEntryRows(
  keywordId: string,
  date: Date,
  results: readonly SearchItem[],
): SerpEntryRow[] {
  return results.slice(0, SERP_CAPTURE_DEPTH).map((item, index) => ({
    keywordId,
    date,
    position: index + 1,
    storeAppId: item.storeAppId,
    title: item.title,
    developer: item.developer ?? null,
    iconUrl: item.iconUrl ?? null,
    ratingAvg: item.ratingAvg ?? null,
    ratingCount: item.ratingCount ?? null,
    shortDescription: item.listingText ?? null,
  }));
}

@Injectable()
export class SerpCapture {
  private readonly logger = new Logger(SerpCapture.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: StoreProviderRegistry,
  ) {}

  async search(
    keyword: KeywordScope,
    finalAttempt: boolean,
    expected: ReadonlySet<string> = NOTHING_EXPECTED,
  ): Promise<SerpAnswer | null> {
    const provider = this.registry.get(keyword.store);
    const ask = () =>
      provider.search(keyword.text, keyword.country, RANK_DEPTH);
    const results = await ask();
    if (results.length > 0) {
      return answerOf(
        await this.recheckMissing(keyword, ask, results, expected),
      );
    }

    const today = utcToday();
    const lastRanked = await this.prisma.serpEntry.findFirst({
      where: { keywordId: keyword.id, date: { lt: today } },
      orderBy: { date: 'desc' },
      select: { date: true },
    });
    if (!lastRanked) {
      return this.confirmEmpty(keyword, ask);
    }
    if (
      !isImplausiblyEmpty({
        resultCount: 0,
        lastSeenOn: lastRanked.date,
        today,
      })
    ) {
      return this.confirmEmpty(keyword, ask);
    }
    const retries = EMPTY_ANSWER_RETRIES[keyword.store];
    const again = await askAgainWhileEmpty(ask, retries, results);
    if (again.length > 0) return answerOf(again);
    return settleOnLastAttempt(
      new ImplausibleResultError(
        keyword.store,
        `"${keyword.text}" returned no results in ${keyword.country} but ranked apps on ${toDateKey(lastRanked.date)}`,
        { retryable: retries > 0 },
      ),
      { finalAttempt, logger: this.logger, next: 'check', settled: null },
    );
  }

  private async recheckMissing(
    keyword: KeywordScope,
    ask: () => Promise<SearchItem[]>,
    results: SearchItem[],
    expected: ReadonlySet<string>,
  ): Promise<SearchItem[]> {
    if (keyword.store !== Store.APP_STORE) return results;
    const missing = missingFrom(results, expected);
    if (missing.length === 0) return results;
    try {
      const again = await ask();
      const stillMissing = missingFrom(again, expected).length;
      this.logger.debug(
        `a second search for "${keyword.text}" in ${keyword.country} left out ${stillMissing} expected apps where the first left out ${missing.length}`,
      );
      return stillMissing < missing.length ? again : results;
    } catch (error) {
      this.logger.warn(
        `a second search for "${keyword.text}" in ${keyword.country} failed, so the first answer stands: ${error instanceof Error ? error.message : String(error)}`,
      );
      return results;
    }
  }

  private async confirmEmpty(
    keyword: KeywordScope,
    ask: () => Promise<SearchItem[]>,
  ): Promise<SerpAnswer> {
    const retries = EMPTY_ANSWER_RETRIES[keyword.store];
    const { confirmed, results } = await confirmEmptyAnswer(ask, retries);
    if (results.length > 0) return answerOf(results);
    if (confirmed) return { results: [], resultCount: 0 };
    this.logger.warn(
      `the first empty answer for "${keyword.text}" in ${keyword.country} stayed unconfirmed, so the count stays unknown until the next check`,
    );
    return { results: [], resultCount: null };
  }

  async store(
    keywordId: string,
    date: Date,
    results: readonly SearchItem[],
  ): Promise<SerpEntryRow[]> {
    const rows = serpEntryRows(keywordId, date, results);
    await this.prisma.withTransaction(async (tx) => {
      await tx.serpEntry.deleteMany({ where: { keywordId, date } });
      await tx.serpEntry.createMany({ data: rows });
    });
    return rows;
  }
}
