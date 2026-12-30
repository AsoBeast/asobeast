import { toDateKey } from '../analytics/days';
import { sentSql } from '../prisma/sent-sql.fixture';
import type { DayChecks } from './day-checks';

interface StoredCheck {
  appId: string;
  keywordId: string;
  date: Date;
  position: number | null;
}

interface AskedDays {
  days: string[];
  appIds: string[];
  keywordIds: string[];
}

const isTextList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

const askedOf = (sent: readonly unknown[]): AskedDays => {
  const [days, appIds, keywordIds] = sentSql(sent).values;
  if (!isTextList(days) || !isTextList(appIds) || !isTextList(keywordIds)) {
    throw new Error('the call asked for no named days');
  }
  return { days, appIds, keywordIds };
};

export const readsDays = (sent: readonly unknown[]): boolean =>
  Array.isArray(sentSql(sent).values[0]);

export const checksOfDays = (
  stored: readonly StoredCheck[],
): Pick<DayChecks, 'keywordIds' | 'positions'> => ({
  keywordIds: stored.map(({ keywordId }) => keywordId),
  positions: stored.map(({ position }) => position),
});

export const dayRowsOf = (
  stored: readonly StoredCheck[],
  sent: readonly unknown[],
) => {
  const asked = askedOf(sent);
  return asked.days.flatMap((day) =>
    asked.appIds
      .map((appId) =>
        stored.filter(
          (check) =>
            check.appId === appId &&
            toDateKey(check.date) === day &&
            asked.keywordIds.includes(check.keywordId),
        ),
      )
      .filter((checks) => checks.length > 0)
      .map((checks) => ({
        date: checks[0].date,
        appId: checks[0].appId,
        checks: checksOfDays(checks),
      })),
  );
};

export const askedDays = (queryRaw: jest.Mock) =>
  queryRaw.mock.calls
    .filter(readsDays)
    .map((sent: unknown[]) => askedOf(sent))
    .map(({ appIds, days }) => ({ appIds, days }));
