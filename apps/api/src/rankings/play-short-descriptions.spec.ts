import { Store } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  keepPlayShortDescriptions,
  keptShortDescriptions,
  withKeptShortDescriptions,
} from './play-short-descriptions';

const day = new Date('2026-12-02T00:00:00.000Z');

function setup() {
  const createMany = jest.fn().mockResolvedValue({ count: 0 });
  const prisma = {
    playShortDescription: { createMany },
  } as unknown as PrismaService;
  return { prisma, createMany };
}

const detailsOf = (summaries: Record<string, string | undefined>) =>
  new Map(
    Object.entries(summaries).map(([storeAppId, summary]) => [
      storeAppId,
      { summary },
    ]),
  );

describe('keepPlayShortDescriptions', () => {
  it('keeps one row per app read', async () => {
    const { prisma, createMany } = setup();

    await keepPlayShortDescriptions(
      prisma,
      'us',
      detailsOf({
        'com.a': 'Habit tracker for you',
        'com.b': ' Plan your day ',
      }),
      day,
    );

    expect(createMany).toHaveBeenCalledTimes(1);
    expect(createMany).toHaveBeenCalledWith({
      data: [
        {
          storeAppId: 'com.a',
          country: 'us',
          day,
          text: 'Habit tracker for you',
        },
        { storeAppId: 'com.b', country: 'us', day, text: ' Plan your day ' },
      ],
      skipDuplicates: true,
    });
  });

  it('writes in one order whatever the ranks, so two scores never lock each other', async () => {
    const { prisma, createMany } = setup();

    await keepPlayShortDescriptions(
      prisma,
      'us',
      detailsOf({ 'com.c': 'Third', 'com.a': 'First', 'com.b': 'Second' }),
      day,
    );

    const [{ data }] = createMany.mock.calls[0] as [
      { data: { storeAppId: string }[] },
    ];
    expect(data.map((row) => row.storeAppId)).toEqual([
      'com.a',
      'com.b',
      'com.c',
    ]);
  });

  it('skips an app without a short description or with a blank one', async () => {
    const { prisma, createMany } = setup();

    await keepPlayShortDescriptions(
      prisma,
      'us',
      detailsOf({ 'com.a': undefined, 'com.b': '', 'com.c': '   ' }),
      day,
    );

    expect(createMany).not.toHaveBeenCalled();
  });

  it('writes nothing when no detail was read', async () => {
    const { prisma, createMany } = setup();

    await keepPlayShortDescriptions(prisma, 'us', new Map(), day);

    expect(createMany).not.toHaveBeenCalled();
  });

  it('skips a text longer than twice the store limit', async () => {
    const { prisma, createMany } = setup();

    await keepPlayShortDescriptions(
      prisma,
      'us',
      detailsOf({ 'com.a': '🧩'.repeat(160), 'com.b': 'x'.repeat(161) }),
      day,
    );

    const [{ data }] = createMany.mock.calls[0] as [
      { data: { storeAppId: string }[] },
    ];
    expect(data.map((row) => row.storeAppId)).toEqual(['com.a']);
  });
});

describe('keptShortDescriptions', () => {
  const setupRead = (rows: unknown[] = []) => {
    const findMany = jest.fn().mockResolvedValue(rows);
    const prisma = {
      playShortDescription: { findMany },
    } as unknown as PrismaService;
    return { prisma, findMany };
  };

  it('reads the newest text read by the end of the shown day', async () => {
    const { prisma, findMany } = setupRead([
      {
        storeAppId: 'com.a',
        text: 'Plan your day',
        day: new Date('2026-12-03T00:00:00.000Z'),
      },
    ]);

    const kept = await keptShortDescriptions(
      prisma,
      { store: Store.GOOGLE_PLAY, country: 'us' },
      ['com.a', 'com.b'],
      '2026-12-10',
    );

    expect(findMany).toHaveBeenCalledWith({
      where: {
        storeAppId: { in: ['com.a', 'com.b'] },
        country: 'us',
        day: {
          gte: new Date('2026-11-25T00:00:00.000Z'),
          lte: new Date('2026-12-10T00:00:00.000Z'),
        },
      },
      orderBy: { day: 'desc' },
      distinct: ['storeAppId'],
      select: { storeAppId: true, text: true, day: true },
    });
    expect(kept).toEqual(
      new Map([['com.a', { text: 'Plan your day', seenOn: '2026-12-03' }]]),
    );
  });

  it.each([
    ['without ids', Store.GOOGLE_PLAY, []],
    ['on the app store', Store.APP_STORE, ['1234']],
  ])('asks nothing %s', async (_, store, storeAppIds) => {
    const { prisma, findMany } = setupRead();

    const kept = await keptShortDescriptions(
      prisma,
      { store, country: 'us' },
      storeAppIds,
      '2026-12-10',
    );

    expect(kept.size).toBe(0);
    expect(findMany).not.toHaveBeenCalled();
  });
});

describe('withKeptShortDescriptions', () => {
  it('fills only apps without a captured listing', () => {
    const seenOn = '2026-12-03';

    const { lines, seenOn: days } = withKeptShortDescriptions(
      new Map([
        ['own', 'Build habits'],
        ['rival', null],
      ]),
      new Map([
        ['own', { text: 'An older text', seenOn }],
        ['rival', { text: 'Plan your day', seenOn }],
        ['other', { text: 'Track your streaks', seenOn }],
      ]),
    );

    expect(lines).toEqual(
      new Map([
        ['own', 'Build habits'],
        ['rival', null],
        ['other', 'Track your streaks'],
      ]),
    );
    expect(days).toEqual(new Map([['other', seenOn]]));
  });
});
