import { Store } from '@prisma/client';
import type { TrackedKeywordItem } from '@asobeast/shared';
import { KeywordsService } from '../keywords/keywords.service';
import { PrismaService } from '../prisma/prisma.service';
import type { ScreenshotPolicy } from '../screenshots/screenshot-policy';
import { ScreenshotsService } from '../screenshots/screenshots.service';
import { ListingDraft, MetadataService } from './metadata.service';

const tracked = (text: string, country: string): TrackedKeywordItem => ({
  keywordId: `kw_${text}_${country}`,
  text,
  country,
  source: 'MANUAL',
  active: true,
  latestPosition: null,
  latestDepth: null,
  previousPosition: null,
  positionDelta1d: null,
  positionDelta7d: null,
  traffic: null,
  difficulty: null,
  volume: null,
  relevance: null,
  opportunity: null,
  bucket: null,
  scoredAt: null,
  scoreProvenance: null,
  serpVolatility7d: null,
});

const listing = (id: string, title: string) => ({
  id,
  title,
  subtitle: null,
  summary: null,
  description: '',
});

type StoredListing = ReturnType<typeof listing> & {
  raw?: unknown;
  subtitleUnread?: boolean;
};

const shot = (snapshotId: string, position: number, caption: string) => ({
  snapshotId,
  workspaceId: 'ws_1',
  position,
  url: `https://is1-ssl.mzstatic.com/image/thumb/${snapshotId}/${position}.jpg`,
  assetKey: `${snapshotId}/${position}`,
  status: 'read',
  caption,
  recipe: null,
  readAt: null,
});

const build = (
  store: Store,
  options: {
    listings?: Record<string, StoredListing>;
    tracked?: TrackedKeywordItem[];
    country?: string;
    defaultLocalization?: string | null;
  } = {},
) => {
  const listings: Record<string, StoredListing> = options.listings ?? {
    home: listing('snap_us', 'Focus Timer'),
    de: listing('snap_de', 'Fokus Timer'),
  };
  const appSnapshot = {
    findMany: jest.fn(
      ({
        where,
      }: {
        where: { country: string | null; localization: { in: string[] } };
      }) =>
        Promise.resolve(
          where.localization.in.flatMap((tag) => {
            const found = listings[`${where.country ?? 'home'}:${tag}`];
            return found ? [{ ...found, localization: tag }] : [];
          }),
        ),
    ),
    findFirst: jest.fn(
      ({
        where,
      }: {
        where: { country: string | null; localization: string | null };
      }) =>
        Promise.resolve(
          listings[
            [where.country ?? 'home', where.localization]
              .filter(Boolean)
              .join(':')
          ] ?? null,
        ),
    ),
  };
  const snapshotScreenshot = {
    findMany: jest
      .fn()
      .mockResolvedValue([
        shot('snap_us', 1, 'Track every habit'),
        shot('snap_de', 1, 'Gewohnheiten verfolgen'),
      ]),
  };
  const prisma = {
    app: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'app_1',
        store,
        name: 'Focus Timer',
        country: options.country ?? 'us',
        defaultLocalization: options.defaultLocalization ?? null,
        storeAppId: 'com.focus.timer',
      }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    appSnapshot,
    snapshotScreenshot,
    keywordField: { findMany: jest.fn().mockResolvedValue([]) },
    keywordFieldSync: { findFirst: jest.fn().mockResolvedValue(null) },
    appLocalization: { findMany: jest.fn().mockResolvedValue([]) },
  } as unknown as PrismaService;
  const stored = options.tracked ?? [
    tracked('habit', 'us'),
    tracked('gewohnheiten', 'de'),
    tracked('habit', 'de'),
  ];
  const keywords = {
    listTracked: jest.fn().mockResolvedValue(stored),
  } as unknown as KeywordsService;
  const policy = {
    state: jest
      .fn()
      .mockReturnValue(store === Store.GOOGLE_PLAY ? 'unsupported' : 'on'),
  } as unknown as ScreenshotPolicy;
  const service = new MetadataService(
    prisma,
    keywords,
    new ScreenshotsService(prisma, policy),
  );
  return { service, stored, appSnapshot, snapshotScreenshot };
};

const actionsAudit = async (
  { service, stored }: Pick<ReturnType<typeof build>, 'service' | 'stored'>,
  country: string,
  draft: ListingDraft | null = null,
) =>
  service.auditForActions(
    'app_1',
    country,
    await service.listingsOf('app_1', stored),
    draft,
  );

describe('MetadataService.audit', () => {
  it('reads each listing once and takes its screenshots from that snapshot', async () => {
    const { service, appSnapshot, snapshotScreenshot } = build(Store.APP_STORE);

    const result = await service.audit('app_1');

    expect(appSnapshot.findFirst).toHaveBeenCalledTimes(2);
    expect(snapshotScreenshot.findMany).toHaveBeenCalledTimes(1);
    expect(snapshotScreenshot.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { snapshotId: { in: ['snap_us', 'snap_de'] } },
      }),
    );
    expect(
      result.coverage.map((row) => [row.text, row.screenshotText]),
    ).toEqual([
      ['habit', { covered: true, positions: [1] }],
      ['gewohnheiten', { covered: true, positions: [1] }],
      ['habit', { covered: false, positions: [] }],
    ]);
  });

  it('covers a keyword of a market through the native localization of that market', async () => {
    const { service } = build(Store.APP_STORE, {
      listings: {
        home: listing('snap_us', 'Where Am I? GeoGuess Map Quiz'),
        pl: listing('snap_pl', 'Where Am I? GeoGuess Map Quiz'),
        'pl:pl': listing('snap_pl_pl', 'Where Am I? Quiz Geograficzny'),
      },
      tracked: [tracked('quiz geograficzny', 'pl')],
    });

    const result = await service.audit('app_1');

    expect(result.coverage[0]).toMatchObject({
      uncovered: false,
      listingCountry: 'pl',
      fields: [
        { field: 'title', covered: true, localization: 'pl' },
        { field: 'subtitle', covered: false },
      ],
    });
  });

  it('suggests a keyword field for the localization being read', async () => {
    const { service } = build(Store.APP_STORE, {
      listings: {
        home: listing('snap_us', 'Where Am I? GeoGuess Map Quiz'),
        'home:pl': listing('snap_us_pl', 'Where Am I? Quiz Geograficzny'),
      },
      tracked: [tracked('quiz geograficzny', 'pl')],
      country: 'pl',
    });

    const result = await service.audit('app_1', undefined, 'pl');

    expect(result.localization).toBe('pl');

    expect(result.keywordFieldSuggestion).toMatchObject({
      localization: 'pl',
    });
  });

  it('shows the native home field in the default view', async () => {
    const { service } = build(Store.APP_STORE, {
      listings: { home: listing('snap_pl', 'Dzienniczek Ucznia') },
      tracked: [tracked('frekwencja', 'pl')],
      country: 'pl',
      defaultLocalization: 'pl',
    });

    const result = await service.audit('app_1');

    expect('localization' in result).toBe(false);
    expect(result.keywordFieldSuggestion).toMatchObject({
      localization: 'pl',
    });
  });

  it('drafts a second localization for actions and keeps the market view', async () => {
    const built = build(Store.APP_STORE, {
      listings: {
        home: listing('snap_us', 'Where Am I? GeoGuess Map Quiz'),
        'home:es-MX': listing('snap_us_mx', 'Donde Estoy'),
      },
      tracked: [tracked('juego de mapas', 'us')],
    });

    const result = await actionsAudit(built, 'us', {
      texts: { title: 'Donde Estoy Juego de Mapas' },
      localization: 'es-MX',
    });

    expect(result.coverage[0].uncovered).toBe(false);
    expect(result.coverage[0].fields).toContainEqual({
      field: 'title',
      covered: true,
      localization: 'es-MX',
    });
    expect(result.fields.find((field) => field.field === 'title')?.value).toBe(
      'Where Am I? GeoGuess Map Quiz',
    );
  });

  it('tells actions when the market listing could not read its subtitle', async () => {
    const homeListing = (subtitleUnread: boolean) =>
      build(Store.APP_STORE, {
        listings: {
          home: { ...listing('snap_us', 'Focus Timer'), subtitleUnread },
        },
        tracked: [tracked('habit', 'us')],
      });

    const unread = await actionsAudit(homeListing(true), 'us');
    const read = await actionsAudit(homeListing(false), 'us');
    const filled = await actionsAudit(homeListing(true), 'us', {
      texts: { subtitle: 'Habit tracker' },
      localization: null,
    });

    expect(unread.subtitleUnread).toBe(true);
    expect(read.subtitleUnread).toBe(false);
    expect(filled.subtitleUnread).toBe(false);
  });

  it('audits every market for actions from one load of the listings', async () => {
    const { service, stored, appSnapshot } = build(Store.APP_STORE);
    const listings = await service.listingsOf('app_1', [
      ...stored,
      { ...tracked('paused', 'fr'), active: false },
      tracked('unknown', 'zz'),
    ]);
    const reads = appSnapshot.findFirst.mock.calls.length;

    const home = await service.auditForActions('app_1', 'us', listings);
    const market = await service.auditForActions('app_1', 'de', listings);

    expect(reads).toBe(3);
    expect(appSnapshot.findFirst).toHaveBeenCalledTimes(reads);
    expect(listings.active.map((item) => item.country)).toEqual([
      'us',
      'de',
      'de',
    ]);
    expect(home.coverage.map((row) => row.text)).toEqual(['habit']);
    expect(market.coverage.map((row) => row.text)).toEqual([
      'gewohnheiten',
      'habit',
    ]);
    expect(market.fields[0].value).toBe('Fokus Timer');
  });

  it.each<[string, unknown, string[]]>([
    [
      'the developer and the bundle id spell the name',
      { developer: 'Flighty LLC', appId: 'com.flightyapp.flighty' },
      ['flighty'],
    ],
    [
      'only the developer spells a name',
      { developer: 'Flighty LLC', appId: 'com.example.tracker' },
      ['flighty', 'live', 'flight', 'tracker'],
    ],
  ])('names the title words to keep when %s', async (_evidence, raw, keeps) => {
    const built = build(Store.APP_STORE, {
      listings: {
        home: { ...listing('snap_us', 'Flighty – Live Flight Tracker'), raw },
      },
      tracked: [tracked('delays', 'us')],
    });

    const { placements } = await actionsAudit(built, 'us');

    expect(
      placements.get('kw_delays_us')?.find(({ field }) => field === 'title')
        ?.keeps,
    ).toEqual(keeps);
  });

  it('audits a drafted market whose every keyword is paused', async () => {
    const { service } = build(Store.GOOGLE_PLAY);
    const paused = [
      tracked('habit', 'us'),
      { ...tracked('gewohnheiten', 'de'), active: false },
    ];

    const market = await service.auditForActions(
      'app_1',
      'de',
      await service.listingsOf('app_1', paused, ['de']),
      { texts: { title: 'Fokus Wecker' }, localization: null },
    );

    expect(market.fields[0].value).toBe('Fokus Wecker');
    expect(market.coverage).toEqual([]);
  });

  it('keeps the store translation note on the text a draft leaves alone', async () => {
    const built = build(Store.GOOGLE_PLAY, {
      listings: {
        home: {
          ...listing('snap_us', 'Focus Timer'),
          summary: 'a'.repeat(95) as never,
        },
      },
      tracked: [tracked('habit', 'us')],
    });
    const shortRules = async (texts: ListingDraft['texts']) =>
      (await actionsAudit(built, 'us', { texts, localization: null })).fields
        .find(({ field }) => field === 'shortDescription')
        ?.issues.map(({ rule }) => rule)
        .filter((rule) => rule !== 'no-tracked-keyword');

    expect(await shortRules({ title: 'Focus Clock' })).toEqual([
      'store-translation',
    ]);
    expect(
      await shortRules({
        title: 'Focus Clock',
        shortDescription: 'a'.repeat(95),
      }),
    ).toEqual(['store-translation']);
    expect(await shortRules({ shortDescription: 'b'.repeat(95) })).toEqual([
      'over-limit',
    ]);
  });

  it('hands the strong split to actions only', async () => {
    const built = build(Store.APP_STORE, {
      listings: { home: listing('snap_us', 'Photo Lab Editor') },
      tracked: [tracked('photo editor', 'us')],
    });

    const result = await built.service.audit('app_1');
    const forActions = await actionsAudit(built, 'us');

    expect(JSON.stringify(result)).not.toContain('strongSplit');
    expect(forActions.coverage[0]).toMatchObject({
      text: 'photo editor',
      strongSplit: true,
    });
  });

  it('reads a google play title its developer spells as the name of the app', async () => {
    const { service } = build(Store.GOOGLE_PLAY, {
      listings: {
        home: {
          ...listing('snap_us', 'Best Buy'),
          raw: { developer: 'Best Buy' },
        },
      },
      tracked: [],
    });

    const result = await service.audit('app_1');

    expect(
      result.fields
        .find((field) => field.field === 'title')
        ?.issues.map((issue) => issue.rule),
    ).not.toContain('policy-term');
  });

  it('reports no error for a google play listing the store translated, and keeps it for a draft', async () => {
    const { service } = build(Store.GOOGLE_PLAY, {
      listings: {
        home: listing('snap_us', 'Focus Timer'),
        de: { ...listing('snap_de', 'Fokus Timer'), summary: 'a'.repeat(107) },
      },
      tracked: [],
    });
    const rulesOf = async (draft: { shortDescription: string } | null) =>
      (await service.audit('app_1', 'de', null, draft)).fields
        .find((field) => field.field === 'shortDescription')
        ?.issues.map((issue) => issue.rule);

    expect(await rulesOf(null)).toEqual(['store-translation']);
    expect(await rulesOf({ shortDescription: 'b'.repeat(81) })).toContain(
      'over-limit',
    );
  });

  it('advises the title of a google play listing the store translated, never the translated text', async () => {
    const built = build(Store.GOOGLE_PLAY, {
      listings: {
        home: listing('snap_us', 'Focus Timer'),
        de: { ...listing('snap_de', 'Fokus Timer'), summary: 'a'.repeat(107) },
      },
      tracked: [tracked('pomodoro uhr', 'de')],
    });

    const { placements } = await actionsAudit(built, 'de');

    expect(
      placements
        .get('kw_pomodoro uhr_de')
        ?.map(({ field, room, keeps, blockedBy }) => ({
          field,
          room,
          keeps,
          blockedBy,
        })),
    ).toEqual([
      { field: 'title', room: true, keeps: undefined, blockedBy: [] },
      {
        field: 'shortDescription',
        room: false,
        keeps: undefined,
        blockedBy: ['over-limit'],
      },
      { field: 'description', room: true, keeps: undefined, blockedBy: [] },
    ]);
  });

  it('never reads screenshots for a google play audit', async () => {
    const { service, appSnapshot, snapshotScreenshot } = build(
      Store.GOOGLE_PLAY,
    );

    const result = await service.audit('app_1');

    expect(appSnapshot.findFirst).toHaveBeenCalledTimes(3);
    expect(snapshotScreenshot.findMany).not.toHaveBeenCalled();
    expect('screenshotText' in result).toBe(false);
  });
});
