import { AppSnapshot, Store } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { StoreRequestError } from '../store-providers/errors';
import { LocalizationBackfill } from './localization-backfill.service';
import type { LocalizedCaptureSettlement } from './localized-capture-settlement';
import type {
  ListedApp,
  LocalizedCapture,
  LocalizedListingCapture,
} from './localized-listing-capture.service';

const APP: ListedApp = {
  id: 'app_1',
  workspaceId: 'ws_a',
  store: Store.APP_STORE,
  storeAppId: '6657987209',
  country: 'us',
  defaultLocalization: null,
  isCompetitor: false,
};

const PAYLOAD = {
  workspaceId: 'ws_a',
  appId: APP.id,
  country: 'be',
};

const IMPORTED_AT = new Date('2026-11-28T10:00:00.000Z');

const snapshot = (
  localization: string | null,
  title: string,
  capturedAt = IMPORTED_AT,
): AppSnapshot =>
  ({
    id: `snap_${localization ?? 'default'}`,
    appId: APP.id,
    country: 'be',
    localization,
    title,
    subtitle: null,
    subtitleUnread: false,
    description: `${title} description`,
    version: '4.0',
    raw: { screenshots: [] },
    capturedAt,
  }) as unknown as AppSnapshot;

const FALLBACK = snapshot(null, 'English');
const READ_FALLBACK = { ...FALLBACK, subtitleUnavailable: false };
const DUTCH = snapshot(
  'nl',
  'Nederlands',
  new Date('2026-11-28T10:00:05.000Z'),
);

const answered = (
  overrides: Partial<LocalizedCapture> = {},
): LocalizedCapture => ({
  changes: [],
  listings: [],
  probes: [],
  failed: [],
  complete: true,
  ...overrides,
});

const build = (
  options: {
    app?: ListedApp | null;
    fallback?: AppSnapshot | null;
    stored?: AppSnapshot[];
    captured?: LocalizedCapture;
  } = {},
) => {
  const findMany = jest.fn().mockResolvedValue(options.stored ?? []);
  const prisma = {
    app: {
      findFirst: jest
        .fn()
        .mockResolvedValue(options.app === undefined ? APP : options.app),
    },
    appSnapshot: {
      findFirst: jest
        .fn()
        .mockResolvedValue(
          options.fallback === undefined ? FALLBACK : options.fallback,
        ),
      findMany,
    },
  } as unknown as PrismaService;
  const plannedReads = jest.fn().mockResolvedValue(['nl', 'fr']);
  const capture = jest.fn().mockResolvedValue(options.captured ?? answered());
  const settle = jest.fn().mockResolvedValue(undefined);
  const backfill = new LocalizationBackfill(
    prisma,
    { plannedReads, capture } as unknown as LocalizedListingCapture,
    { settle } as unknown as LocalizedCaptureSettlement,
  );
  return { backfill, plannedReads, capture, settle, findMany };
};

describe('LocalizationBackfill', () => {
  it('reads every planned localization when none was stored since the default listing', async () => {
    const { backfill, capture, plannedReads } = build();

    await backfill.resolve(PAYLOAD);

    expect(plannedReads).toHaveBeenCalledWith(APP, 'be', READ_FALLBACK);
    expect(capture).toHaveBeenCalledWith(APP, 'be', READ_FALLBACK, {
      reads: ['nl', 'fr'],
      stored: [],
    });
  });

  it('skips a localization stored since the default listing', async () => {
    const { backfill, capture, findMany } = build({ stored: [DUTCH] });

    await backfill.resolve(PAYLOAD);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          localization: { in: ['nl', 'fr'] },
          capturedAt: { gte: IMPORTED_AT },
        }) as unknown,
      }),
    );
    expect(capture).toHaveBeenCalledWith(APP, 'be', READ_FALLBACK, {
      reads: ['fr'],
      stored: [{ localization: 'nl', listing: DUTCH }],
    });
  });

  it('settles with the stored rows as probes and listings beside the reads', async () => {
    const french = { title: 'Français', description: 'fr', raw: {} };
    const { backfill, settle } = build({
      stored: [DUTCH],
      captured: answered({
        listings: [french],
        probes: [{ localization: 'fr', echoed: false }],
      }),
    });

    await backfill.resolve(PAYLOAD);

    expect(settle).toHaveBeenCalledTimes(1);
    expect(settle).toHaveBeenCalledWith({
      app: APP,
      market: 'be',
      listing: READ_FALLBACK,
      localized: expect.objectContaining({
        listings: [DUTCH, french],
        probes: [
          { localization: 'nl', echoed: false },
          { localization: 'fr', echoed: false },
        ],
        complete: true,
      }) as unknown,
      released: false,
    });
  });

  it('reports a stored row that repeats the default page as echoed', async () => {
    const echo = { ...FALLBACK, id: 'snap_nl', localization: 'nl' };
    const { backfill, settle } = build({ stored: [echo] });

    await backfill.resolve(PAYLOAD);

    expect(settle).toHaveBeenCalledWith(
      expect.objectContaining({
        localized: expect.objectContaining({
          probes: [{ localization: 'nl', echoed: true }],
        }) as unknown,
      }),
    );
  });

  it('compares with a default listing whose subtitle the store did not answer as unread', async () => {
    const unread = {
      ...FALLBACK,
      subtitle: null,
      subtitleUnread: true,
    } as AppSnapshot;
    const { backfill, capture } = build({ fallback: unread });

    await backfill.resolve(PAYLOAD);

    expect(capture).toHaveBeenCalledWith(
      APP,
      'be',
      { ...unread, subtitleUnavailable: true },
      expect.anything(),
    );
  });

  it('rethrows the first failure itself and settles nothing', async () => {
    const error = new StoreRequestError(Store.APP_STORE, 'getApp', 'HTTP 429');
    const { backfill, settle } = build({
      captured: answered({
        failed: [
          { localization: 'nl', error },
          { localization: 'fr', error: new Error('second') },
        ],
        complete: false,
      }),
    });

    await expect(backfill.resolve(PAYLOAD)).rejects.toBe(error);
    expect(settle).not.toHaveBeenCalled();
  });

  it.each([
    ['an app that no longer exists', { app: null }],
    ['a google play app', { app: { ...APP, store: Store.GOOGLE_PLAY } }],
    ['a market without a default listing', { fallback: null }],
  ])('calls no store for %s', async (_case, options) => {
    const { backfill, capture, settle } = build(options);

    await backfill.resolve(PAYLOAD);

    expect(capture).not.toHaveBeenCalled();
    expect(settle).not.toHaveBeenCalled();
  });
});
