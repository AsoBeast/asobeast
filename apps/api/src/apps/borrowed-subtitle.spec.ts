import { Store } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import type { NormalizedApp } from '../store-providers/types';
import { borrowSubtitle, subtitleSources } from './borrowed-subtitle';

const READ: NormalizedApp = {
  store: Store.APP_STORE,
  storeAppId: '493145008',
  title: 'Headspace: Meditation & Sleep',
  description: 'Meditate every day',
  subtitleUnavailable: false,
  subtitleForeign: true,
  raw: {},
  searchable: true,
};

const APP = { id: 'app_1', country: 'gb', defaultLocalization: null };
const AU_GB = { app: APP, market: 'au', localization: 'en-GB' } as const;
const NOW = new Date('2026-12-04T10:00:00.000Z');

const prismaWith = (
  source: { subtitle: string | null; subtitleUnread: boolean } | null,
  ships = true,
) => {
  const findFirst = jest.fn().mockResolvedValue(source);
  const shipped = jest
    .fn()
    .mockResolvedValue(ships ? { localization: 'en-GB' } : null);
  const prisma = {
    appSnapshot: { findFirst },
    appLocalization: { findFirst: shipped },
  } as unknown as PrismaService;
  return { prisma, findFirst, shipped };
};

describe('subtitleSources', () => {
  it('reads English (U.K.) from storefronts whose default it is, never the market itself', () => {
    const sources = subtitleSources({ country: 'us' }, 'au', 'en-GB');

    expect(sources).toEqual(expect.arrayContaining(['gb', 'ie']));
    expect(sources).not.toEqual(
      expect.arrayContaining(['au', 'nz', 'us', 'de']),
    );
  });

  it('reads the home listing only while its recorded default is the localization', () => {
    expect(subtitleSources({ country: 'gb' }, 'au', 'en-GB')).toContain('gb');
    expect(
      subtitleSources(
        { country: 'gb', defaultLocalization: 'en-US' },
        'au',
        'en-GB',
      ),
    ).not.toContain('gb');
    expect(
      subtitleSources(
        { country: 'au', defaultLocalization: 'en-GB' },
        'nz',
        'en-GB',
      ),
    ).toContain('au');
  });
});

describe('borrowSubtitle', () => {
  it('reads nothing for a page that answered in the localization asked for', async () => {
    const { prisma, findFirst } = prismaWith(null);
    const read = { ...READ, subtitle: 'Own line', subtitleForeign: undefined };

    await expect(borrowSubtitle(prisma, AU_GB, read, NOW)).resolves.toEqual({
      listing: read,
      evidence: read,
    });
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('takes the newest default listing captured since the previous UTC day', async () => {
    const { prisma, findFirst } = prismaWith({
      subtitle: 'Mental Health, Stress, Anxiety',
      subtitleUnread: false,
    });

    const { listing, evidence } = await borrowSubtitle(
      prisma,
      AU_GB,
      READ,
      NOW,
    );

    expect(listing).toEqual({
      ...READ,
      subtitle: 'Mental Health, Stress, Anxiety',
      subtitleForeign: false,
    });
    expect(evidence).toBe(listing);
    expect(findFirst).toHaveBeenCalledWith({
      where: {
        appId: 'app_1',
        capturedAt: { gte: new Date('2026-12-03T00:00:00.000Z') },
        OR: expect.arrayContaining([
          { country: null, localization: null },
          { country: 'ie', localization: null },
        ]) as unknown,
      },
      orderBy: { capturedAt: 'desc' },
      select: { subtitle: true, subtitleUnread: true },
    });
  });

  it('takes a source read without a subtitle as a known empty subtitle', async () => {
    const { prisma } = prismaWith({ subtitle: null, subtitleUnread: false });

    const { listing } = await borrowSubtitle(prisma, AU_GB, READ, NOW);

    expect(listing).toEqual({
      ...READ,
      subtitle: undefined,
      subtitleForeign: false,
    });
  });

  it.each([
    ['no source listing', null],
    [
      'a source whose subtitle was never read',
      { subtitle: null, subtitleUnread: true },
    ],
  ])('leaves the subtitle unknown with %s', async (_case, source) => {
    const { prisma } = prismaWith(source);

    await expect(borrowSubtitle(prisma, AU_GB, READ, NOW)).resolves.toEqual({
      listing: READ,
      evidence: READ,
    });
  });

  it('lets a borrowed subtitle prove nothing for a localization the app does not record', async () => {
    const { prisma } = prismaWith(
      { subtitle: 'Mental Health, Stress, Anxiety', subtitleUnread: false },
      false,
    );

    const { listing, evidence } = await borrowSubtitle(
      prisma,
      AU_GB,
      READ,
      NOW,
    );

    expect(listing.subtitle).toBe('Mental Health, Stress, Anxiety');
    expect(evidence).toBe(READ);
  });
});
