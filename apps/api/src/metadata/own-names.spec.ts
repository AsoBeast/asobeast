import { Store } from '@prisma/client';
import { lintTitle } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import {
  loadOwnListing,
  loadOwnNames,
  loadProvenName,
  provenNameOf,
  storeOwnNames,
} from './own-names';

const prismaWith = (snapshot: { raw: unknown } | null) => {
  const findFirst = jest.fn().mockResolvedValue(snapshot);
  return {
    findFirst,
    prisma: { appSnapshot: { findFirst } } as unknown as PrismaService,
  };
};

const PLAY_APP = {
  id: 'app_1',
  store: Store.GOOGLE_PLAY,
  storeAppId: 'com.dts.freefireth',
};

describe('storeOwnNames', () => {
  const severityOf = (title: string, developer: string) =>
    lintTitle(title, 30, 'GOOGLE_PLAY', {
      ownNames: storeOwnNames(Store.GOOGLE_PLAY, developer, 'com.bb.app'),
    }).find((issue) => issue.rule === 'policy-term')?.severity;

  it.each([
    ['Best Buy Shop', 'Best Buy Co., Inc', 'warn'],
    ['Best Buy Shop', 'Best Buy S.p.A.', 'warn'],
    ['Best Buy Shop', 'Best Buy', 'warn'],
    ['Best Buy Shop', 'Best Buyers Inc', 'error'],
    ['Best App Notes', 'Best Apps Studio', 'error'],
    ['Best Shop', 'Best Inc', 'error'],
    ['Best Shop', 'Inc', 'error'],
  ])('reads "%s" by "%s" as %s', (title, developer, severity) => {
    expect(severityOf(title, developer)).toBe(severity);
  });
});

describe('loadOwnNames', () => {
  it('reads the developer of the newest home listing and the package', async () => {
    const { prisma, findFirst } = prismaWith({ raw: { developer: 'Garena' } });

    await expect(loadOwnNames(prisma, PLAY_APP)).resolves.toEqual([
      'Garena',
      'com',
      'dts',
      'freefireth',
      'garena',
    ]);
    expect(findFirst).toHaveBeenCalledTimes(1);
    expect(findFirst).toHaveBeenCalledWith({
      where: { appId: 'app_1', country: null, localization: null },
      orderBy: { capturedAt: 'desc' },
      select: { raw: true },
    });
  });

  it('answers the package alone without a developer', async () => {
    await expect(
      loadOwnNames(prismaWith(null).prisma, PLAY_APP),
    ).resolves.toEqual(['com', 'dts', 'freefireth']);
    await expect(
      loadOwnNames(
        prismaWith({ raw: { title: 'Free Fire' } }).prisma,
        PLAY_APP,
      ),
    ).resolves.toEqual(['com', 'dts', 'freefireth']);
  });

  it('reads nothing for an App Store app', async () => {
    const { prisma, findFirst } = prismaWith({ raw: { developer: 'Garena' } });

    await expect(
      loadOwnNames(prisma, {
        id: 'app_2',
        store: Store.APP_STORE,
        storeAppId: '123',
      }),
    ).resolves.toEqual([]);
    expect(findFirst).not.toHaveBeenCalled();
  });
});

describe('loadOwnListing', () => {
  it.each([
    ['shows ads', { developer: 'Garena', adSupported: true }, false],
    ['shows no ads', { developer: 'Garena', adSupported: false }, true],
    ['does not say', { developer: 'Garena' }, false],
  ])('reads whether a Play listing %s in one query', async (_, raw, adFree) => {
    const { prisma, findFirst } = prismaWith({ raw });

    await expect(loadOwnListing(prisma, PLAY_APP)).resolves.toEqual({
      ownNames: ['Garena', 'com', 'dts', 'freefireth', 'garena'],
      adFree,
    });
    expect(findFirst).toHaveBeenCalledTimes(1);
  });

  it('knows nothing about the ads of an App Store app', async () => {
    const { prisma, findFirst } = prismaWith({ raw: { adSupported: false } });

    await expect(
      loadOwnListing(prisma, {
        id: 'app_2',
        store: Store.APP_STORE,
        storeAppId: '123',
      }),
    ).resolves.toEqual({ ownNames: [], adFree: false });
    expect(findFirst).not.toHaveBeenCalled();
  });
});

describe('loadProvenName', () => {
  const APP_STORE_APP = {
    id: 'app_2',
    store: Store.APP_STORE,
    storeAppId: '1358823008',
  };

  it('compares the developer with the bundle id of an App Store snapshot', async () => {
    const { prisma } = prismaWith({
      raw: { developer: 'Flighty LLC', appId: 'com.flightyapp.flighty' },
    });

    await expect(loadProvenName(prisma, APP_STORE_APP)).resolves.toBe(
      'flighty',
    );
  });

  it('never reads the numeric App Store id as a bundle id', async () => {
    const { prisma } = prismaWith({ raw: { developer: '1358823008' } });

    await expect(loadProvenName(prisma, APP_STORE_APP)).resolves.toBeNull();
  });

  it('compares the developer with the package of a Google Play app', async () => {
    const { prisma } = prismaWith({ raw: { developer: 'FreeFireTH' } });

    await expect(loadProvenName(prisma, PLAY_APP)).resolves.toBe('freefireth');
  });

  it('proves nothing without a captured listing', async () => {
    await expect(
      loadProvenName(prismaWith(null).prisma, PLAY_APP),
    ).resolves.toBeNull();
  });
});

describe('provenNameOf', () => {
  it.each<[string | null, string | null, string | null]>([
    ['Flighty LLC', 'com.flightyapp.flighty', 'flighty'],
    ['TeleClinic GmbH', 'com.TeleClinic.TeleClinic', 'teleclinic'],
    ['Pixel Lab, Inc.', 'com.example.pixellab', 'pixellab'],
    ['Sony Corporation', 'com.sony.songpal.mdr', null],
    ['Acme Inc.', 'com.acme.photoeditor', null],
    ['Photo Editor Apps', 'com.acme.photoeditor', null],
    ['Best Buy Co., Inc', 'com.bestbuy.android', null],
    ['LLC', 'com.example.llc', null],
    ['', '', null],
    [null, 'com.example.flighty', null],
    ['Flighty LLC', null, null],
  ])('reads %j with %j as %j', (developer, packageId, name) => {
    expect(provenNameOf(developer, packageId)).toBe(name);
  });
});
