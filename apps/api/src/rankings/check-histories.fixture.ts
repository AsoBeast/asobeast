import { DAY_MS, toDateKey } from '../analytics/days';
import { sentSql } from '../prisma/sent-sql.fixture';
import type { DayCheck } from './check-histories';

type NestedCheck = Pick<DayCheck, 'date' | 'position'> & Partial<DayCheck>;

interface NestedRow {
  keywordId: string;
  keyword?: { rankings?: readonly NestedCheck[] };
}

interface TrackedQuery {
  where: { appId: string };
}

interface AskedHistories {
  appId: string;
  keywordIds: string[];
  from: string | string[];
  to?: string;
}

const isAsked = (day: string, { from, to }: AskedHistories): boolean =>
  Array.isArray(from)
    ? from.includes(day)
    : day >= from && (to === undefined || day <= to);

const askedOf = (sent: readonly unknown[]): AskedHistories => {
  const [appId, keywordIds, from, to] = sentSql(sent).values;
  return { appId, keywordIds, from, to } as AskedHistories;
};

const historyRow = (
  { keywordId, keyword }: NestedRow,
  asked: AskedHistories,
) => {
  const checks = (keyword?.rankings ?? []).filter(({ date }) =>
    isAsked(toDateKey(date), asked),
  );
  return {
    keywordId,
    checks: {
      days: checks.map(({ date }) => date.getTime() / DAY_MS),
      positions: checks.map(({ position }) => position),
      depths: checks.map(({ depth }) => depth ?? 200),
      resultCounts: checks.map(({ resultCount }) => resultCount ?? null),
    },
  };
};

export const historyRowsOf = (
  checks: readonly (NestedCheck & { appId: string; keywordId: string })[],
  sent: readonly unknown[],
) => {
  const asked = askedOf(sent);
  return asked.keywordIds
    .map((keywordId) => ({
      keywordId,
      rankings: checks.filter(
        (check) => check.appId === asked.appId && check.keywordId === keywordId,
      ),
    }))
    .map(({ keywordId, rankings }) =>
      historyRow({ keywordId, keyword: { rankings } }, asked),
    )
    .filter(({ checks: { days } }) => days.length > 0);
};

export const historiesOf = (
  findTracked: jest.Mock<unknown, [query: TrackedQuery]>,
) =>
  jest.fn(async (...sent: unknown[]) => {
    const asked = askedOf(sent);
    const reads = findTracked.mock.results.filter(
      (_, call) => findTracked.mock.calls[call][0].where.appId === asked.appId,
    );
    const rows = await Promise.all(
      reads.map(({ value }) => value as Promise<NestedRow[]>),
    );
    return rows
      .flat()
      .filter(({ keyword }) => keyword !== undefined)
      .filter(({ keywordId }) => asked.keywordIds.includes(keywordId))
      .map((row) => historyRow(row, asked));
  });

export const historyWindows = (queryRaw: jest.Mock) =>
  queryRaw.mock.calls.map((sent: unknown[]) => {
    const { appId, from, to } = askedOf(sent);
    return { appId, from, to };
  });
