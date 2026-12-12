import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import type { PrismaService } from '../prisma/prisma.service';
import { RunTrigger } from './run-trigger';

const build = (cron: string, startedAt: Date | null) => {
  const findUnique = jest
    .fn()
    .mockResolvedValue(startedAt === null ? null : { startedAt });
  const prisma = {
    dailyRun: { findUnique },
  } as unknown as PrismaService;
  const config = { get: () => cron } as unknown as ConfigService<Env, true>;
  return { trigger: new RunTrigger(prisma, config), findUnique };
};

describe('RunTrigger', () => {
  it('answers when a caught up run actually started, not the slot it missed', async () => {
    const { trigger, findUnique } = build(
      '0 9 * * *',
      new Date('2026-12-11T19:39:00Z'),
    );

    await expect(
      trigger.latest(new Date('2026-12-11T20:00:00Z')),
    ).resolves.toEqual({
      slot: new Date('2026-12-11T09:00:00Z'),
      startedAt: new Date('2026-12-11T19:39:00Z'),
    });
    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { date: new Date('2026-12-11T00:00:00Z') },
      }),
    );
  });

  it('answers the slot of a day adopted from an earlier version', async () => {
    const { trigger } = build('0 9 * * *', new Date('2026-12-11T09:00:00Z'));

    await expect(
      trigger.latest(new Date('2026-12-11T20:00:00Z')),
    ).resolves.toEqual({
      slot: new Date('2026-12-11T09:00:00Z'),
      startedAt: new Date('2026-12-11T09:00:00Z'),
    });
  });

  it('answers the slot of a day with no recorded run', async () => {
    const { trigger } = build('0 9 * * *', null);

    await expect(
      trigger.latest(new Date('2026-12-11T20:00:00Z')),
    ).resolves.toEqual({
      slot: new Date('2026-12-11T09:00:00Z'),
      startedAt: new Date('2026-12-11T09:00:00Z'),
    });
  });

  it('reads the run of the last weekday a weekday schedule ran', async () => {
    const { trigger, findUnique } = build('0 9 * * 1-5', null);

    await expect(
      trigger.latest(new Date('2026-12-13T12:00:00Z')),
    ).resolves.toEqual({
      slot: new Date('2026-12-11T09:00:00Z'),
      startedAt: new Date('2026-12-11T09:00:00Z'),
    });
    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { date: new Date('2026-12-11T00:00:00Z') },
      }),
    );
  });

  it('falls back to a day ago for a cron it cannot parse', async () => {
    const { trigger } = build('not a cron', null);

    await expect(
      trigger.latest(new Date('2026-12-11T20:00:00Z')),
    ).resolves.toEqual({
      slot: new Date('2026-12-10T20:00:00Z'),
      startedAt: new Date('2026-12-10T20:00:00Z'),
    });
  });
});
