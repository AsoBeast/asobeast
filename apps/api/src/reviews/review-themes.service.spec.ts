import type { ConfigService } from '@nestjs/config';
import { Store } from '@prisma/client';
import type { Env } from '../config/env';
import type { PrismaService } from '../prisma/prisma.service';
import { ReviewThemesService } from './review-themes.service';

const APP = {
  id: 'app_1',
  name: 'Habit Tracker',
  store: Store.APP_STORE,
  country: 'us',
};

const crash = (id: number, score: number) => ({
  id: `r${id}`,
  title: null,
  text: 'the app crashes on launch every single time',
  score,
});
const praise = (id: number) => ({
  id: `p${id}`,
  title: null,
  text: 'lovely calm design and great reminders',
  score: 5,
});

const build = () => {
  const baseline = [
    ...Array.from({ length: 30 }, (_, index) => praise(index)),
    ...Array.from({ length: 6 }, (_, index) => crash(index, 1)),
  ];
  const day = Array.from({ length: 6 }, (_, index) => crash(index, 1));
  const findMany = jest
    .fn()
    .mockResolvedValueOnce(baseline)
    .mockResolvedValueOnce(day);
  const service = new ReviewThemesService(
    {
      app: { findFirst: jest.fn().mockResolvedValue(APP) },
      review: { findMany, fields: { repliedAt: {} } },
    } as unknown as PrismaService,
    { get: () => 2 } as unknown as ConfigService<Env, true>,
  );
  return { service, findMany };
};

describe('ReviewThemesService.dayTheme', () => {
  it('reads the newest reviews as the baseline and the day as the shown set', async () => {
    const { service, findMany } = build();

    await service.dayTheme(APP, '2026-11-02');

    expect(findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ where: { appId: 'app_1' }, take: 500 }),
    );
    expect(findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: {
          appId: 'app_1',
          reviewedAt: {
            gte: new Date('2026-11-02T00:00:00.000Z'),
            lt: new Date('2026-11-03T00:00:00.000Z'),
          },
        },
        take: 200,
      }),
    );
  });

  it('answers the theme the reviews page would show first', async () => {
    const day = build();
    const page = build();

    const theme = await day.service.dayTheme(APP, '2026-11-02');
    const themes = await page.service.themes('app_1', {});

    expect(theme).not.toBeNull();
    expect(theme).toEqual({
      phrase: themes.themes[0].phrase,
      kind: themes.themes[0].kind,
      mentions: themes.themes[0].mentions,
    });
  });

  it('answers null when nothing stands out', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const service = new ReviewThemesService(
      { review: { findMany } } as unknown as PrismaService,
      { get: () => 2 } as unknown as ConfigService<Env, true>,
    );

    await expect(service.dayTheme(APP, '2026-11-02')).resolves.toBeNull();
  });

  it('merges pending reviews of the day into the shown set', async () => {
    const findMany = jest
      .fn()
      .mockResolvedValueOnce(
        Array.from({ length: 30 }, (_, index) => praise(index)),
      )
      .mockResolvedValueOnce([praise(99)]);
    const service = new ReviewThemesService(
      { review: { findMany } } as unknown as PrismaService,
      { get: () => 2 } as unknown as ConfigService<Env, true>,
    );
    const pending = Array.from({ length: 4 }, (_, index) => ({
      reviewId: `n${index}`,
      score: 1,
      text: 'the app crashes on launch every single time',
      updatedAt: new Date('2026-11-02T09:00:00.000Z'),
    }));

    const theme = await service.dayTheme(APP, '2026-11-02', pending);

    expect(theme).toEqual(
      expect.objectContaining({
        kind: 'complaint',
        phrase: expect.stringContaining('crash') as string,
      }),
    );
  });

  it('keeps pending reviews of another day out of the shown set but in the baseline', async () => {
    const without = build();
    const withEarlier = build();
    const earlier = [
      {
        reviewId: 'old',
        score: 1,
        text: 'the app crashes on launch every single time',
        updatedAt: new Date('2026-11-01T09:00:00.000Z'),
      },
    ];

    const expected = await without.service.dayTheme(APP, '2026-11-02');
    const theme = await withEarlier.service.dayTheme(
      APP,
      '2026-11-02',
      earlier,
    );

    expect(theme?.mentions).toBe(expected?.mentions);
  });

  it('reads the same two queries with pending reviews', async () => {
    const plain = build();
    const pending = build();

    await plain.service.dayTheme(APP, '2026-11-02');
    await pending.service.dayTheme(APP, '2026-11-02', [
      {
        reviewId: 'n1',
        score: 1,
        text: 'crashes',
        updatedAt: new Date('2026-11-02T09:00:00.000Z'),
      },
    ]);

    expect(pending.findMany.mock.calls).toEqual(plain.findMany.mock.calls);
  });
});

describe('ReviewThemesService.themes compared with the period before', () => {
  const FROM = new Date('2026-11-19T00:00:00.000Z');
  const many = (reviews: unknown[]) => [
    ...reviews,
    ...Array.from({ length: 30 }, (_, index) => praise(100 + index)),
  ];

  const serviceOver = (...answers: unknown[][]) => {
    const findMany = jest.fn().mockResolvedValue([]);
    for (const answer of answers) findMany.mockResolvedValueOnce(answer);
    const service = new ReviewThemesService(
      {
        app: { findFirst: jest.fn().mockResolvedValue(APP) },
        review: { findMany, fields: { repliedAt: {} } },
      } as unknown as PrismaService,
      { get: () => 2 } as unknown as ConfigService<Env, true>,
    );
    return { service, findMany };
  };

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-12-19T15:00:00.000Z') });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('reads the earlier period under the version, never the stars, the reply state or the order', async () => {
    const { service, findMany } = serviceOver();

    await service.themes('app_1', {
      from: FROM,
      version: '2.0.0',
      score: 1,
      replyState: 'drafted',
      sort: 'lowest',
      compare: 'previous',
    });

    expect(findMany).toHaveBeenCalledTimes(3);
    expect(findMany).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        where: {
          AND: [
            {
              appId: 'app_1',
              version: '2.0.0',
              reviewedAt: {
                gte: new Date('2026-10-19T00:00:00.000Z'),
                lt: FROM,
              },
            },
            {},
          ],
        },
        orderBy: [
          { reviewedAt: { sort: 'desc', nulls: 'last' } },
          { id: 'desc' },
        ],
        take: 500,
      }),
    );
  });

  it('reads no review written after the last day it names', async () => {
    const { service, findMany } = serviceOver();

    await service.themes('app_1', { from: FROM, compare: 'previous' });

    const reviewedAt = { gte: FROM, lt: new Date('2026-12-20T00:00:00.000Z') };
    for (const read of [1, 2]) {
      expect(findMany).toHaveBeenNthCalledWith(
        read,
        expect.objectContaining({
          where: { AND: [{ appId: 'app_1', reviewedAt }, {}] },
        }),
      );
    }
  });

  it('names both periods and their reviews', async () => {
    const period = many([crash(1, 1)]);
    const { service } = serviceOver(period, period, many([]));

    const { comparison } = await service.themes('app_1', {
      from: FROM,
      compare: 'previous',
    });

    expect(comparison).toMatchObject({
      period: { from: '2026-11-19', to: '2026-12-19', reviews: 31 },
      previous: { from: '2026-10-19', to: '2026-11-18', reviews: 30 },
    });
  });

  it('reads two sets and answers as before without compare', async () => {
    const { service, findMany } = serviceOver();

    const answer = await service.themes('app_1', { from: FROM });

    expect(findMany).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(answer)).toBe(
      '{"themes":[],"reviews":0,"negativeScoreMax":2}',
    );
  });

  it('answers no comparison for a first day after today, without a third read', async () => {
    const { service, findMany } = serviceOver();

    await expect(
      service.themes('app_1', {
        from: new Date('2026-12-20T00:00:00.000Z'),
        compare: 'previous',
      }),
    ).resolves.toMatchObject({ comparison: null });
    expect(findMany).toHaveBeenCalledTimes(2);
  });
});
