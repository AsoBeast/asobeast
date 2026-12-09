import { PrismaService } from '../prisma/prisma.service';
import { PeerComparisonReader } from './peer-comparison.reader';

const FROM = new Date('2026-11-10T00:00:00.000Z');
const TO = new Date('2026-11-30T00:00:00.000Z');
const SUBJECT = { id: 'app-1', storeAppId: 'com.own.app' };

const day = (key: string): Date => new Date(`${key}T00:00:00.000Z`);

const fakePrisma = (tracked: string[] = ['k1', 'k2']) => ({
  trackedKeyword: {
    findMany: jest
      .fn()
      .mockResolvedValue(tracked.map((keywordId) => ({ keywordId }))),
  },
  keywordRanking: {
    findMany: jest.fn().mockResolvedValue([
      { keywordId: 'k1', date: day('2026-11-20'), resultCount: 10 },
      { keywordId: 'k1', date: day('2026-11-21'), resultCount: 0 },
      { keywordId: 'k2', date: day('2026-11-20'), resultCount: null },
    ]),
  },
  app: {
    findMany: jest.fn().mockResolvedValue([
      {
        id: 'comp-1',
        storeAppId: 'com.rival.app',
        name: 'Rival',
        iconUrl: null,
      },
    ]),
  },
  $queryRaw: jest.fn().mockResolvedValue([
    {
      keywordId: 'k1',
      day: '2026-11-20',
      apps: ['com.own.app', 'com.rival.app', 'com.own.app'],
      capturedAt: new Date('2026-11-20T03:00:00.000Z'),
    },
    {
      keywordId: 'k2',
      day: '2026-11-22',
      apps: ['com.rival.app'],
      capturedAt: new Date('2026-11-22T03:00:00.000Z'),
    },
  ]),
});

const readerOf = (prisma: ReturnType<typeof fakePrisma>) =>
  new PeerComparisonReader(prisma as unknown as PrismaService);

const sqlOf = (call: unknown[]) => {
  const [strings, ...values] = call as [TemplateStringsArray, ...unknown[]];
  return { sql: strings.join('?'), values };
};

describe('PeerComparisonReader.read', () => {
  it('reads every tracked keyword of the market, active or paused', async () => {
    const prisma = fakePrisma();
    await readerOf(prisma).read(SUBJECT, 'us', FROM, TO);
    expect(prisma.trackedKeyword.findMany).toHaveBeenCalledWith({
      where: { appId: 'app-1', keyword: { country: 'us' } },
      select: { keywordId: true },
    });
  });

  it('reads the checks and the top 10s from three days before the window', async () => {
    const prisma = fakePrisma();
    await readerOf(prisma).read(SUBJECT, 'us', FROM, TO);
    expect(prisma.keywordRanking.findMany).toHaveBeenCalledWith({
      where: {
        appId: 'app-1',
        keywordId: { in: ['k1', 'k2'] },
        date: { gte: day('2026-11-07'), lte: TO },
      },
      select: { keywordId: true, date: true, resultCount: true },
    });
    const { values } = sqlOf(prisma.$queryRaw.mock.calls[0] as unknown[]);
    expect(values).toEqual([['k1', 'k2'], '2026-11-07', '2026-11-30', 10]);
  });

  it('counts only the lists of days the app checked', async () => {
    const prisma = fakePrisma();
    const inputs = await readerOf(prisma).read(SUBJECT, 'us', FROM, TO);
    expect(inputs.tracked).toBe(2);
    expect(inputs.keywordIds).toEqual(['k1', 'k2']);
    expect(inputs.keywords.get('k1')).toEqual(
      new Map([
        ['2026-11-20', ['com.own.app', 'com.rival.app']],
        ['2026-11-21', []],
      ]),
    );
    expect(inputs.keywords.get('k2')).toEqual(new Map());
  });

  it('maps each competitor by its store app id', async () => {
    const prisma = fakePrisma();
    const inputs = await readerOf(prisma).read(SUBJECT, 'us', FROM, TO);
    expect(prisma.app.findMany).toHaveBeenCalledWith({
      where: { primaryAppId: 'app-1' },
      select: { id: true, storeAppId: true, name: true, iconUrl: true },
    });
    expect(inputs.competitors).toEqual(
      new Map([
        ['com.rival.app', { id: 'comp-1', name: 'Rival', iconUrl: null }],
      ]),
    );
  });

  it('queries nothing else when nothing is tracked', async () => {
    const prisma = fakePrisma([]);
    const inputs = await readerOf(prisma).read(SUBJECT, 'us', FROM, TO);
    expect(inputs.tracked).toBe(0);
    expect(inputs.keywords.size).toBe(0);
    expect(prisma.keywordRanking.findMany).not.toHaveBeenCalled();
    expect(prisma.app.findMany).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('never filters a read by workspace', async () => {
    const prisma = fakePrisma();
    await readerOf(prisma).read(SUBJECT, 'us', FROM, TO);
    const wheres = [
      prisma.trackedKeyword.findMany,
      prisma.keywordRanking.findMany,
      prisma.app.findMany,
    ].map((query: jest.Mock) =>
      JSON.stringify((query.mock.calls as unknown[][])[0][0]),
    );
    wheres.forEach((where) => expect(where).not.toContain('workspaceId'));
  });
});

describe('PeerComparisonReader.listings', () => {
  it('reads the newest top 10 row of each app among the keywords', async () => {
    const prisma = fakePrisma();
    prisma.$queryRaw.mockResolvedValue([
      {
        storeAppId: 'com.rival.app',
        title: 'Rival',
        iconUrl: null,
        developer: 'Rival Inc',
      },
    ]);
    const listings = await readerOf(prisma).listings(
      ['com.rival.app'],
      ['k1'],
      FROM,
      TO,
    );
    const { sql, values } = sqlOf(prisma.$queryRaw.mock.calls[0] as unknown[]);
    expect(sql).toContain('DISTINCT ON ("storeAppId")');
    expect(sql).toContain('ORDER BY "storeAppId", date DESC, position');
    expect(values).toEqual([
      ['com.rival.app'],
      ['k1'],
      '2026-11-10',
      '2026-11-30',
      10,
    ]);
    expect(listings.get('com.rival.app')).toEqual({
      storeAppId: 'com.rival.app',
      title: 'Rival',
      iconUrl: null,
      developer: 'Rival Inc',
    });
  });

  it('answers no listing for no app without a query', async () => {
    const prisma = fakePrisma();
    const listings = await readerOf(prisma).listings([], ['k1'], FROM, TO);
    expect(listings.size).toBe(0);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});

describe('PeerComparisonReader.developerOf', () => {
  it("reads the newest developer an app's search rows name by the end of the window", async () => {
    const prisma = fakePrisma();
    prisma.$queryRaw.mockResolvedValue([{ developer: 'Own Dev' }]);
    const developer = await readerOf(prisma).developerOf('com.own.app', TO);
    const { sql, values } = sqlOf(prisma.$queryRaw.mock.calls[0] as unknown[]);
    expect(sql).toContain('developer IS NOT NULL');
    expect(sql).toContain('ORDER BY date DESC, position');
    expect(values).toEqual(['com.own.app', '2026-11-30']);
    expect(developer).toBe('Own Dev');
  });

  it('answers null when no search row names one', async () => {
    const prisma = fakePrisma();
    prisma.$queryRaw.mockResolvedValue([]);
    await expect(
      readerOf(prisma).developerOf('com.own.app', TO),
    ).resolves.toBeNull();
  });
});
