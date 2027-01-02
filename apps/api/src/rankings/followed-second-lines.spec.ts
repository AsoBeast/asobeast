import { Store } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { followedSecondLines } from './followed-second-lines';

type Row = {
  appId: string;
  subtitle: string | null;
  subtitleUnread?: boolean;
  summary?: string | null;
};

const setup = (rows: Row[] = []) => {
  const findMany = jest
    .fn()
    .mockResolvedValue(rows.map((row) => ({ summary: null, ...row })));
  const prisma = { appSnapshot: { findMany } } as unknown as PrismaService;
  return { prisma, findMany };
};

describe('followedSecondLines', () => {
  it('asks for the newest snapshot of each app in the keyword market before the end of the day', async () => {
    const { prisma, findMany } = setup([
      { appId: 'home-app', subtitle: 'Habit tracker and planner' },
      { appId: 'away-app', subtitle: 'Tracker for streaks' },
    ]);

    const subtitles = await followedSecondLines(
      prisma,
      Store.APP_STORE,
      [
        { id: 'home-app', storeAppId: 'home-store', country: 'us' },
        { id: 'away-app', storeAppId: 'away-store', country: 'gb' },
      ],
      'us',
      '2026-07-01',
    );

    const before = new Date('2026-07-02T00:00:00.000Z');
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany).toHaveBeenCalledWith({
      where: {
        OR: [
          {
            appId: 'home-app',
            country: null,
            localization: null,
            capturedAt: { lt: before },
          },
          {
            appId: 'away-app',
            country: 'us',
            localization: null,
            capturedAt: { lt: before },
          },
        ],
      },
      orderBy: { capturedAt: 'desc' },
      distinct: ['appId'],
      select: {
        appId: true,
        subtitle: true,
        subtitleUnread: true,
        summary: true,
      },
    });
    expect([...subtitles]).toEqual([
      ['home-store', 'Habit tracker and planner'],
      ['away-store', 'Tracker for streaks'],
    ]);
  });

  it('answers nothing without apps', async () => {
    const { prisma, findMany } = setup();

    const subtitles = await followedSecondLines(
      prisma,
      Store.APP_STORE,
      [],
      'us',
      '2026-07-01',
    );

    expect(subtitles.size).toBe(0);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('answers a known empty subtitle as null', async () => {
    const { prisma } = setup([
      { appId: 'quiet-app', subtitle: null },
      { appId: 'blank-app', subtitle: '' },
    ]);

    const subtitles = await followedSecondLines(
      prisma,
      Store.APP_STORE,
      [
        { id: 'quiet-app', storeAppId: 'quiet-store', country: 'us' },
        { id: 'blank-app', storeAppId: 'blank-store', country: 'us' },
      ],
      'us',
      '2026-07-01',
    );

    expect(subtitles.get('quiet-store')).toBeNull();
    expect(subtitles.get('blank-store')).toBeNull();
    expect(subtitles.has('missing-store')).toBe(false);
  });

  it('answers the newest listing among the records of one store app', async () => {
    const { prisma } = setup([
      { appId: 'american-record', subtitle: 'Habit tracker und Planer' },
      { appId: 'german-record', subtitle: 'Gewohnheiten planen' },
    ]);

    const subtitles = await followedSecondLines(
      prisma,
      Store.APP_STORE,
      [
        { id: 'german-record', storeAppId: 'self-store', country: 'de' },
        { id: 'american-record', storeAppId: 'self-store', country: 'us' },
      ],
      'de',
      '2026-07-01',
    );

    expect([...subtitles]).toEqual([
      ['self-store', 'Habit tracker und Planer'],
    ]);
  });

  it('leaves out an app whose subtitle was not read', async () => {
    const { prisma } = setup([
      { appId: 'unread-app', subtitle: null, subtitleUnread: true },
      { appId: 'empty-app', subtitle: null, subtitleUnread: false },
    ]);

    const lines = await followedSecondLines(
      prisma,
      Store.APP_STORE,
      [
        { id: 'unread-app', storeAppId: 'unread-store', country: 'us' },
        { id: 'empty-app', storeAppId: 'empty-store', country: 'us' },
      ],
      'us',
      '2026-07-01',
    );

    expect([...lines]).toEqual([['empty-store', null]]);
  });

  it('never fills an unread newest listing from an older record of the store app', async () => {
    const { prisma } = setup([
      { appId: 'american-record', subtitle: null, subtitleUnread: true },
      { appId: 'german-record', subtitle: 'Gewohnheiten planen' },
    ]);

    const lines = await followedSecondLines(
      prisma,
      Store.APP_STORE,
      [
        { id: 'german-record', storeAppId: 'self-store', country: 'de' },
        { id: 'american-record', storeAppId: 'self-store', country: 'us' },
      ],
      'de',
      '2026-07-01',
    );

    expect(lines.has('self-store')).toBe(false);
  });

  it('reads the short description of a google play listing', async () => {
    const { prisma } = setup([
      { appId: 'play-app', subtitle: 'Ignored', summary: 'Habit tracker' },
      { appId: 'blank-app', subtitle: null, summary: '' },
    ]);

    const lines = await followedSecondLines(
      prisma,
      Store.GOOGLE_PLAY,
      [
        { id: 'play-app', storeAppId: 'com.play', country: 'us' },
        { id: 'blank-app', storeAppId: 'com.blank', country: 'us' },
      ],
      'us',
      '2026-07-01',
    );

    expect([...lines]).toEqual([
      ['com.play', 'Habit tracker'],
      ['com.blank', null],
    ]);
  });
});
