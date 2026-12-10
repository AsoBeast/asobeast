import { Store } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { loadOwnNames } from './own-names';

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

describe('loadOwnNames', () => {
  it('reads the developer of the newest home listing and the package', async () => {
    const { prisma, findFirst } = prismaWith({ raw: { developer: 'Garena' } });

    await expect(loadOwnNames(prisma, PLAY_APP)).resolves.toEqual([
      'Garena',
      'com',
      'dts',
      'freefireth',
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
