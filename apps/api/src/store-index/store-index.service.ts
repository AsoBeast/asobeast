import { Injectable } from '@nestjs/common';
import { Prisma, Store } from '@prisma/client';
import { addDays, toDateKey } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';
import { loadTopTens } from '../rankings/top-ten';
import {
  SearchSourceEpochRow,
  SearchSourceEpochs,
} from './search-source-epochs';
import {
  BaselineDays,
  baselineDays,
  closedDays,
  DaySource,
  daySource,
} from './store-index-calendar';
import { indexDay, KeywordPair } from './store-index-day';
import { pairsByDay } from './store-index-lists';
import { BASELINE_DAYS, STORE_INDEX_METHOD } from './store-index-method';

export const KEYWORD_CHUNK = 100;

export interface StoreIndexRun {
  days: number;
  rows: number;
  scored: number;
}

interface PendingDay {
  day: Date;
  source: DaySource;
  baseline: BaselineDays;
}

interface PendingMarket {
  store: Store;
  country: string;
  keywordIds: string[];
  days: PendingDay[];
}

interface DayTotals extends PendingDay {
  expected: number;
  checked: number;
  pairs: KeywordPair[];
}

const marketKey = (store: Store, country: string): string =>
  `${store}|${country}`;

const storedKey = (store: Store, country: string, day: Date): string =>
  `${marketKey(store, country)}|${toDateKey(day)}`;

const chunksOf = <T>(items: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );

const byTime = (a: Date, b: Date): number => a.getTime() - b.getTime();

function groupEpochs(
  rows: readonly SearchSourceEpochRow[],
): Map<Store, SearchSourceEpochRow[]> {
  const byStore = new Map<Store, SearchSourceEpochRow[]>();
  for (const row of rows) {
    byStore.set(row.store, [...(byStore.get(row.store) ?? []), row]);
  }
  return byStore;
}

function pendingDay(
  day: Date,
  epochs: readonly SearchSourceEpochRow[],
): PendingDay | null {
  const source = daySource(day, epochs);
  return source === null
    ? null
    : { day, source, baseline: baselineDays(day, epochs) };
}

@Injectable()
export class StoreIndexService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly epochs: SearchSourceEpochs,
  ) {}

  async recordClosedDays(now: Date): Promise<StoreIndexRun> {
    await this.epochs.record(now);
    const epochsByStore = groupEpochs(await this.epochs.history());
    const closedByStore = new Map(
      [...epochsByStore].map(([store, epochs]) => [
        store,
        closedDays(now, epochs[0]?.firstSeenAt ?? null),
      ]),
    );
    const allDays = [
      ...new Map(
        [...closedByStore.values()]
          .flat()
          .map((day) => [day.getTime(), day] as const),
      ).values(),
    ].sort(byTime);
    const run: StoreIndexRun = { days: allDays.length, rows: 0, scored: 0 };
    if (allDays.length === 0) return run;
    const markets = await this.pendingMarkets(
      allDays,
      closedByStore,
      epochsByStore,
    );
    for (const market of markets) {
      const rows = await this.scoreMarket(market);
      if (rows.length === 0) continue;
      const { count } = await this.prisma.storeIndexDay.createMany({
        data: rows,
        skipDuplicates: true,
      });
      if (count === 0) continue;
      run.rows += count;
      run.scored += rows.filter((row) => row.value !== null).length;
    }
    return run;
  }

  private async pendingMarkets(
    allDays: readonly Date[],
    closedByStore: ReadonlyMap<Store, Date[]>,
    epochsByStore: ReadonlyMap<Store, SearchSourceEpochRow[]>,
  ): Promise<PendingMarket[]> {
    const stored = await this.prisma.storeIndexDay.findMany({
      where: { method: STORE_INDEX_METHOD, day: { in: [...allDays] } },
      select: { store: true, country: true, day: true },
    });
    const storedKeys = new Set(
      stored.map((row) => storedKey(row.store, row.country, row.day)),
    );
    const keywords = await this.prisma.keyword.findMany({
      where: {
        store: {
          in: [...closedByStore]
            .filter(([, days]) => days.length > 0)
            .map(([store]) => store),
        },
        serpEntries: {
          some: {
            date: { gte: addDays(allDays[0], -2), lte: allDays.at(-1) },
            position: 1,
          },
        },
      },
      select: { id: true, store: true, country: true },
    });
    const markets = new Map<string, PendingMarket>();
    for (const keyword of keywords) {
      const key = marketKey(keyword.store, keyword.country);
      const market = markets.get(key) ?? {
        store: keyword.store,
        country: keyword.country,
        keywordIds: [],
        days: (closedByStore.get(keyword.store) ?? [])
          .filter(
            (day) =>
              !storedKeys.has(storedKey(keyword.store, keyword.country, day)),
          )
          .map((day) => pendingDay(day, epochsByStore.get(keyword.store) ?? []))
          .filter((day): day is PendingDay => day !== null),
      };
      markets.set(key, market);
      market.keywordIds.push(keyword.id);
    }
    return [...markets.values()].filter((market) => market.days.length > 0);
  }

  private async scoreMarket(
    market: PendingMarket,
  ): Promise<Prisma.StoreIndexDayCreateManyInput[]> {
    const totals: DayTotals[] = market.days.map((pending) => ({
      ...pending,
      expected: 0,
      checked: 0,
      pairs: [],
    }));
    const from = addDays(market.days[0].day, -BASELINE_DAYS - 1);
    const to = market.days[market.days.length - 1].day;
    for (const chunk of chunksOf(market.keywordIds, KEYWORD_CHUNK)) {
      const lists = await loadTopTens(this.prisma, chunk, from, to);
      pairsByDay(lists, totals).forEach((found, index) => {
        totals[index].expected += found.expected;
        totals[index].checked += found.checked;
        totals[index].pairs.push(...found.pairs);
      });
    }
    return totals.flatMap((total) => {
      const figures = indexDay({
        expected: total.expected,
        checked: total.checked,
        sourceChanged: total.source.changed,
        pairs: total.pairs,
      });
      if (figures.expected === 0 && figures.scored === 0) return [];
      return [
        {
          store: market.store,
          country: market.country,
          day: total.day,
          method: STORE_INDEX_METHOD,
          source: total.source.source,
          ...figures,
        },
      ];
    });
  }
}
