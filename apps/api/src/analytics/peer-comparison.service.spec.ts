import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Store } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SearchSourceEpochs } from '../store-index/search-source-epochs';
import { addDays, toDateKey } from './days';
import {
  PeerComparisonReader,
  PeerInputs,
  PeerListing,
} from './peer-comparison.reader';
import { PeerComparisonService } from './peer-comparison.service';

const TODAY = new Date('2026-11-30T12:00:00.000Z');
const OWN = 'com.own.app';
const PEERS = ['p1', 'p2', 'p3'];

const APP = {
  id: 'app-1',
  store: 'GOOGLE_PLAY' as Store,
  storeAppId: OWN,
  country: 'us',
  primaryAppId: null as string | null,
};

const windowKeys = (to: string, days: number): string[] =>
  Array.from({ length: days + 4 }, (_, offset) =>
    toDateKey(addDays(new Date(to), offset - days - 3)),
  );

const inputsFor = (to = '2026-11-30'): PeerInputs => {
  const lists = new Map(
    windowKeys(to, 30).map((key) => [key, [OWN, ...PEERS, 'rival']] as const),
  );
  const keywordIds = Array.from({ length: 12 }, (_, index) => `k${index}`);
  return {
    tracked: keywordIds.length,
    keywordIds,
    keywords: new Map(keywordIds.map((id) => [id, lists])),
    competitors: new Map([
      [
        'rival',
        {
          id: 'comp-1',
          name: 'Rival',
          iconUrl: 'https://icons.test/tracked-rival.png',
        },
      ],
    ]),
  };
};

const listing = (
  storeAppId: string,
  developer: string | null,
): PeerListing => ({
  storeAppId,
  title: `Title ${storeAppId}`,
  iconUrl: `https://icons.test/${storeAppId}.png`,
  developer,
});

const setup = (
  app: typeof APP | null = APP,
  developers: Record<string, string | null> = {},
) => {
  const prisma = { app: { findFirst: jest.fn().mockResolvedValue(app) } };
  const reader = {
    read: jest.fn().mockResolvedValue(inputsFor()),
    developerOf: jest.fn().mockResolvedValue(null),
    listings: jest
      .fn()
      .mockImplementation((ids: string[]) =>
        Promise.resolve(
          new Map(
            ids.map((id) => [
              id,
              listing(id, id in developers ? developers[id] : `Dev ${id}`),
            ]),
          ),
        ),
      ),
  };
  const epochs = {
    history: jest.fn().mockResolvedValue([
      {
        store: 'APP_STORE',
        source: 'app_store:1',
        firstSeenAt: new Date('2026-10-01T00:00:00.000Z'),
      },
      {
        store: 'APP_STORE',
        source: 'app_store:2',
        firstSeenAt: new Date('2026-11-20T10:00:00.000Z'),
      },
      {
        store: 'GOOGLE_PLAY',
        source: 'google_play:1',
        firstSeenAt: new Date('2026-10-01T00:00:00.000Z'),
      },
      {
        store: 'GOOGLE_PLAY',
        source: 'google_play:2',
        firstSeenAt: new Date('2026-11-25T10:00:00.000Z'),
      },
    ]),
  };
  const service = new PeerComparisonService(
    prisma as unknown as PrismaService,
    reader as unknown as PeerComparisonReader,
    epochs as unknown as SearchSourceEpochs,
  );
  return { prisma, reader, epochs, service };
};

describe('PeerComparisonService.compare', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(TODAY);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('answers 404 for an app the workspace cannot see', async () => {
    const { service } = setup(null);
    await expect(service.compare('missing', {})).rejects.toThrow(
      new NotFoundException('App missing not found'),
    );
  });

  it('answers 400 for a competitor', async () => {
    const { service, reader } = setup({ ...APP, primaryAppId: 'primary' });
    await expect(service.compare('app-1', {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(reader.read).not.toHaveBeenCalled();
  });

  it('reads the home market over the 30 days ending today by default', async () => {
    const { service, reader } = setup();
    const answer = await service.compare('app-1', {});
    expect(reader.read).toHaveBeenCalledWith(
      { id: 'app-1', storeAppId: OWN },
      'us',
      new Date('2026-10-31T00:00:00.000Z'),
      new Date('2026-11-30T00:00:00.000Z'),
    );
    expect(answer).toMatchObject({
      country: 'us',
      from: '2026-10-31',
      to: '2026-11-30',
      status: 'ready',
      keywords: 12,
      live: 12,
    });
    expect(answer.days).toHaveLength(31);
  });

  it('reads the market and window asked for', async () => {
    const { service, reader } = setup();
    await service.compare('app-1', {
      country: 'de',
      from: '2026-11-01',
      to: '2026-11-15',
    });
    expect(reader.read).toHaveBeenCalledWith(
      { id: 'app-1', storeAppId: OWN },
      'de',
      new Date('2026-11-01T00:00:00.000Z'),
      new Date('2026-11-15T00:00:00.000Z'),
    );
  });

  it('answers 400 past 90 days', async () => {
    const { service } = setup();
    await expect(
      service.compare('app-1', { from: '2026-08-31', to: '2026-11-30' }),
    ).rejects.toThrow(new BadRequestException('Range must not exceed 90 days'));
  });

  it('answers 400 for a from after the default to', async () => {
    const { service } = setup();
    await expect(
      service.compare('app-1', { from: '2026-12-05' }),
    ).rejects.toThrow(new BadRequestException('from must not be after to'));
  });

  it('accepts exactly 90 days', async () => {
    const { service } = setup();
    await expect(
      service.compare('app-1', { from: '2026-09-01', to: '2026-11-30' }),
    ).resolves.toMatchObject({ from: '2026-09-01' });
  });

  it('reads the listings of the app and its peers over the lead window', async () => {
    const { service, reader } = setup();
    await service.compare('app-1', {});
    expect(reader.listings).toHaveBeenCalledWith(
      [OWN, 'rival', 'p1', 'p2', 'p3'],
      inputsFor().keywordIds,
      new Date('2026-10-28T00:00:00.000Z'),
      new Date('2026-11-30T00:00:00.000Z'),
    );
  });

  it('flags the peers of the same developer and pools the rest', async () => {
    const { service } = setup(APP, { [OWN]: 'Own Dev', p2: 'Own Dev' });
    const answer = await service.compare('app-1', {});
    const p2 = answer.peers.find(({ storeAppId }) => storeAppId === 'p2');
    expect(p2).toMatchObject({ sameDeveloper: true, pooled: false });
    expect(answer.pool).toEqual({ peers: 3, share: 100, change: 0 });
  });

  it("reads the app's own developer beyond the top 10 when no top 10 names it", async () => {
    const { service, reader } = setup(APP, { [OWN]: null, p2: 'Own Dev' });
    reader.developerOf.mockResolvedValue('Own Dev');
    const answer = await service.compare('app-1', {});
    expect(reader.developerOf).toHaveBeenCalledWith(
      OWN,
      new Date('2026-11-30T00:00:00.000Z'),
    );
    const p2 = answer.peers.find(({ storeAppId }) => storeAppId === 'p2');
    expect(p2).toMatchObject({ sameDeveloper: true, pooled: false });
  });

  it('asks for no developer beyond the top 10 when a top 10 names it', async () => {
    const { service, reader } = setup(APP, { [OWN]: 'Own Dev' });
    await service.compare('app-1', {});
    expect(reader.developerOf).not.toHaveBeenCalled();
  });

  it('flags nobody when the app has no known developer', async () => {
    const { service } = setup(APP, { [OWN]: null, p2: null });
    const answer = await service.compare('app-1', {});
    expect(answer.peers.some(({ sameDeveloper }) => sameDeveloper)).toBe(false);
    expect(answer.pool).toEqual({ peers: 4, share: 100, change: 0 });
  });

  it('names each peer and maps a tracked competitor to its app id', async () => {
    const { service } = setup();
    const answer = await service.compare('app-1', {});
    expect(answer.peers[0]).toEqual({
      storeAppId: 'rival',
      title: 'Title rival',
      iconUrl: 'https://icons.test/rival.png',
      competitorId: 'comp-1',
      sameDeveloper: false,
      pooled: true,
      keywords: 12,
      share: 100,
      change: 0,
    });
    expect(answer.peers[1]).toMatchObject({
      storeAppId: 'p1',
      competitorId: null,
    });
  });

  it('names a tracked competitor without a listing from its own app', async () => {
    const { service, reader } = setup();
    reader.listings.mockResolvedValue(new Map());
    const answer = await service.compare('app-1', {});
    expect(answer.peers[0]).toMatchObject({
      storeAppId: 'rival',
      title: 'Rival',
      iconUrl: 'https://icons.test/tracked-rival.png',
    });
  });

  it('answers a peer without a listing with no title or icon', async () => {
    const { service, reader } = setup();
    reader.listings.mockResolvedValue(new Map());
    const answer = await service.compare('app-1', {});
    expect(answer.peers[1]).toMatchObject({
      storeAppId: 'p1',
      title: null,
      iconUrl: null,
    });
  });

  it("names the search changes of the app's store only", async () => {
    const { service } = setup();
    const answer = await service.compare('app-1', {});
    expect(answer.searchChanges).toEqual([
      '2026-11-25',
      '2026-11-26',
      '2026-11-27',
      '2026-11-28',
    ]);
  });

  it('names no search change past the last day the lines reach', async () => {
    const { service, reader } = setup();
    reader.read.mockResolvedValue(inputsFor('2026-11-26'));
    const answer = await service.compare('app-1', {});
    expect(answer.days.at(-1)?.date).toBe('2026-11-26');
    expect(answer.searchChanges).toEqual(['2026-11-25', '2026-11-26']);
  });

  it('names no search change when no day is shown', async () => {
    const { service, reader } = setup();
    reader.read.mockResolvedValue(inputsFor('2026-11-20'));
    const answer = await service.compare('app-1', {
      from: '2026-11-25',
      to: '2026-11-30',
    });
    expect(answer).toMatchObject({ status: 'thin', live: 0, days: [] });
    expect(answer.searchChanges).toEqual([]);
  });
});
