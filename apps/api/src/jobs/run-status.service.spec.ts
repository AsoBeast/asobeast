import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import type { PrismaService } from '../prisma/prisma.service';
import { RunStatusService } from './run-status.service';
import { RunTrigger } from './run-trigger';

const NOW = new Date('2026-12-07T09:00:00.000Z');

const ranking = (keywordId: string, createdAt: string) => ({
  keywordId,
  createdAt: new Date(createdAt),
});

const AFTER_MIDNIGHT = ranking('kw_1', '2026-12-07T00:30:00.000Z');
const AFTER_TRIGGER = ranking('kw_2', '2026-12-07T03:20:00.000Z');

const build = (
  rankings: { keywordId: string; createdAt: Date }[],
  runStartedAt: Date | null = null,
) => {
  const queryRaw = jest.fn(
    (strings: TemplateStringsArray, ...values: unknown[]) => {
      if (!strings.join(' ').includes('"KeywordRanking"')) {
        return Promise.resolve([
          {
            store: 'APP_STORE',
            tracked: 2,
            keywordIds: ['kw_1', 'kw_2'],
            appIds: ['app_1'],
            checks: ['app_1~kw_1', 'app_1~kw_2'],
          },
        ]);
      }
      const since = values.find(
        (value): value is Date => value instanceof Date,
      );
      const captured = rankings.filter(
        (row) => since !== undefined && row.createdAt >= since,
      );
      return Promise.resolve([
        {
          store: 'APP_STORE',
          captured: new Set(captured.map((row) => row.keywordId)).size,
          lastCaptureAt: null,
        },
      ]);
    },
  );
  const prisma = {
    $queryRaw: queryRaw,
    dailyRun: {
      findUnique: jest
        .fn()
        .mockResolvedValue(runStartedAt ? { startedAt: runStartedAt } : null),
    },
  } as unknown as PrismaService;
  const config = {
    get: () => '0 3 * * *',
  } as unknown as ConfigService<Env, true>;
  return new RunStatusService(prisma, new RunTrigger(prisma, config));
};

describe('RunStatusService', () => {
  it('names when a caught up run started instead of the slot it missed', async () => {
    const service = build([], new Date('2026-12-07T08:40:00.000Z'));

    const status = await service.forWorkspace(NOW);

    expect(status.startedAt).toBe('2026-12-07T08:40:00.000Z');
  });

  it('keeps checks between the slot and a late start after midnight', async () => {
    const service = build(
      [
        ranking('kw_1', '2026-12-07T04:00:00.000Z'),
        ranking('kw_2', '2026-12-07T04:10:00.000Z'),
      ],
      new Date('2026-12-07T08:40:00.000Z'),
    );

    const status = await service.forWorkspace(
      new Date('2026-12-08T01:00:00.000Z'),
    );

    expect(status).toMatchObject({
      captured: 2,
      startedAt: '2026-12-07T08:40:00.000Z',
    });
  });

  it('counts a keyword checked after midnight before the trigger', async () => {
    const service = build([AFTER_MIDNIGHT, AFTER_TRIGGER]);

    const status = await service.forWorkspace(NOW);

    expect(status).toMatchObject({ captured: 2, tracked: 2 });
  });

  it("does not count yesterday's checks after today's trigger", async () => {
    const service = build([
      ranking('kw_3', '2026-12-06T22:00:00.000Z'),
      AFTER_MIDNIGHT,
      AFTER_TRIGGER,
    ]);

    const status = await service.forWorkspace(NOW);

    expect(status.captured).toBe(2);
  });
});
