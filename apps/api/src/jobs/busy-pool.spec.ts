import { Prisma, Store } from '@prisma/client';
import { CURRENT_FORMULA_VERSIONS } from '@asobeast/shared';
import { StatementTimeoutError } from '../prisma/prisma.errors';
import {
  ProxyAccountRefusedError,
  ProxyPoolUnavailableError,
} from '../store-providers/egress/proxy-pool.service';
import {
  BUSY_POOL_LIMIT_MS,
  busyPoolRetryAt,
  DATABASE_RETRY_MS,
  endsQuietly,
} from './busy-pool';
import {
  discoverKeywordJobId,
  isoWeekKey,
  JOBS,
  scoreJobId,
  utcDateKey,
} from './jobs.types';

const NOW = Date.parse('2026-10-28T12:00:00.000Z');
const busy = new ProxyPoolUnavailableError(Store.GOOGLE_PLAY, 120_000, 5_000);
const accountRefused = new ProxyAccountRefusedError(
  Store.GOOGLE_PLAY,
  402,
  60_000,
);

describe('busyPoolRetryAt', () => {
  it('looks again one poll interval later while the job is young enough', () => {
    expect(busyPoolRetryAt({ timestamp: NOW - 60_000 }, busy, NOW)).toBe(
      NOW + 5_000,
    );
  });

  it('looks again later while the proxy refuses the account', () => {
    expect(busyPoolRetryAt({ timestamp: NOW }, accountRefused, NOW)).toBe(
      NOW + 60_000,
    );
  });

  it('lets a job that waited for the whole limit fail', () => {
    expect(
      busyPoolRetryAt({ timestamp: NOW - BUSY_POOL_LIMIT_MS }, busy, NOW),
    ).toBeNull();
  });

  it('looks again shortly while the database is in crash recovery', () => {
    const recovering = new Prisma.PrismaClientKnownRequestError(
      'Database error. Code: `57P03`. Message: `the database system is in recovery mode`',
      {
        code: 'P2039',
        clientVersion: '7.10.1',
        meta: {
          driverAdapterError: {
            cause: {
              originalCode: '57P03',
              kind: 'postgres',
            },
          },
        },
      },
    );

    expect(busyPoolRetryAt({ timestamp: NOW }, recovering, NOW)).toBe(
      NOW + DATABASE_RETRY_MS,
    );
  });

  it('spends an attempt on a statement the database stopped at its limit', () => {
    const stopped = new StatementTimeoutError(300_000, { cause: null });

    expect(busyPoolRetryAt({ timestamp: NOW }, stopped, NOW)).toBeNull();
  });

  it('never delays a job that failed for another reason', () => {
    expect(
      busyPoolRetryAt({ timestamp: NOW }, new Error('parse failure'), NOW),
    ).toBeNull();
  });
});

describe('endsQuietly', () => {
  const scoreIn = (bucket: string, ageMs = BUSY_POOL_LIMIT_MS) => ({
    name: JOBS.SCORE_KEYWORD,
    id: scoreJobId('kw_1', bucket),
    timestamp: NOW - ageMs,
  });
  const thisWeek = isoWeekKey(new Date(NOW));

  it('ends a weekly score that found no endpoint for the whole limit', () => {
    expect(endsQuietly(scoreIn(thisWeek), busy, NOW)).toBe(true);
  });

  it('keeps a younger weekly score waiting', () => {
    expect(
      endsQuietly(scoreIn(thisWeek, BUSY_POOL_LIMIT_MS - 1), busy, NOW),
    ).toBe(false);
  });

  it.each([
    ['a first score', scoreIn(utcDateKey(new Date(NOW)))],
    ...Object.values(CURRENT_FORMULA_VERSIONS).map(
      (version) => [`a rescore for ${version}`, scoreIn(version)] as const,
    ),
    [
      'a weekly discovery check',
      {
        name: JOBS.DISCOVER_KEYWORD,
        id: discoverKeywordJobId('app_1', 'kw_1', thisWeek),
        timestamp: NOW - BUSY_POOL_LIMIT_MS,
      },
    ],
    ['a score without an id', { ...scoreIn(thisWeek), id: undefined }],
  ])('lets %s fail', (_case, job) => {
    expect(endsQuietly(job, busy, NOW)).toBe(false);
  });

  it.each([
    ['the proxy refused the account', accountRefused],
    ['the database went away', new Error('Connection terminated')],
    ['the store answered something else', new Error('parse failure')],
  ])('lets a weekly score fail when %s', (_case, error) => {
    expect(endsQuietly(scoreIn(thisWeek), error, NOW)).toBe(false);
  });
});
