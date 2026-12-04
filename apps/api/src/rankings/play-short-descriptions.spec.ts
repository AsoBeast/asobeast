import { PrismaService } from '../prisma/prisma.service';
import { keepPlayShortDescriptions } from './play-short-descriptions';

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
