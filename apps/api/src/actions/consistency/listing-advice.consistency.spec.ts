import { Store } from '@prisma/client';
import { detectActions, PreviewedAction } from '../action-preview';
import {
  adviceSettles,
  allAtOnceHolds,
  appliedActionResolves,
  detectionIsStable,
  everyKeywordActionPlaced,
  noLostCoverage,
  noNewErrors,
} from './advice-invariants.fixture';
import { draftFor } from './apply-advice.fixture';
import {
  caseKeywordId,
  contextOf,
  draftedContextOf,
  ListingCase,
} from './listing-case.fixture';

const NOW = new Date('2026-12-08T12:00:00Z');

const LISTING_RULES = [
  'keyword.add_uncovered',
  'keyword.push_to_top10',
  'metadata.fix_lint',
];

const actionFor = (
  actions: PreviewedAction[],
  rule: string,
  keyword: string,
): PreviewedAction | undefined =>
  actions.find(
    (action) =>
      action.rule === rule && action.keywordId === caseKeywordId(keyword),
  );

function adviceFailures(
  listing: ListingCase,
  rule: string,
  keyword: string,
): string[] {
  const context = contextOf(listing, NOW);
  const actions = detectActions(context, NOW);
  const action = actionFor(actions, rule, keyword);
  if (!action || action.withheld) {
    return [`no live ${rule} for ${keyword}`];
  }
  const draft = draftFor(action, listing);
  if (!draft) return [`${rule} for ${keyword} has no advice to apply`];
  const after = draftedContextOf(context, listing, draft);
  return [
    ...appliedActionResolves(action, after, NOW),
    ...noNewErrors(context, after),
    ...noLostCoverage(context, after),
    ...adviceSettles(listing, NOW),
    ...allAtOnceHolds(listing, NOW),
    ...detectionIsStable(context, NOW),
    ...everyKeywordActionPlaced(actions),
  ];
}

const evidenceOf = (action: PreviewedAction | undefined) =>
  action?.evidence as unknown as {
    placements?: { field: string; words: string; room: boolean }[];
    blockedBy?: string[];
    heldBy?: string;
  };

const detectedFor = (listing: ListingCase, rule: string, keyword: string) =>
  actionFor(detectActions(contextOf(listing, NOW), NOW), rule, keyword);

const G1: ListingCase = {
  store: Store.GOOGLE_PLAY,
  country: 'us',
  appName: 'AppName',
  title: 'AppName: KeywordA KeywordB',
  shortDescription:
    'Fast utility for organizing daily workflows, reminders and custom presets.',
  description: 'AppName keeps your routine in one place.',
  keywords: [
    { text: 'keyworda keywordb' },
    { text: 'keywordb keywordc' },
    { text: 'keyworda keywordc' },
  ],
};

const G2: ListingCase = {
  store: Store.GOOGLE_PLAY,
  country: 'us',
  appName: 'Shield VPN',
  title: 'Shield VPN',
  shortDescription: 'Private browsing on any network.',
  description: 'Shield VPN keeps your connection private.',
  keywords: [{ text: 'free vpn' }],
};

const G3: ListingCase = {
  store: Store.APP_STORE,
  country: 'us',
  appName: 'Photo Lab',
  title: 'Photo Lab',
  subtitle: 'Filters and effects',
  keywordField: 'retouch,collage',
  description: 'Photo Lab brings your pictures to life.',
  keywords: [{ text: 'photo editor' }],
};

const G4: ListingCase = {
  store: Store.APP_STORE,
  country: 'us',
  appName: 'Snap',
  title: 'Snap',
  subtitle: '',
  keywordField: 'filters',
  description: 'Snap keeps your pictures sharp.',
  keywords: [{ text: 'camera app' }],
};

const G5_TEXT = 'learn spanish vocabulary with games';

const G5_APP_STORE: ListingCase = {
  store: Store.APP_STORE,
  country: 'us',
  appName: 'Lingo',
  title: 'Lingo',
  subtitle: '',
  description: 'Lingo makes daily practice easy.',
  keywords: [{ text: G5_TEXT }],
};

const G5_PLAY: ListingCase = {
  store: Store.GOOGLE_PLAY,
  country: 'us',
  appName: 'Lingo',
  title: 'Lingo',
  shortDescription: '',
  description: 'Lingo makes daily practice easy.',
  keywords: [{ text: G5_TEXT }],
};

const G6: ListingCase = {
  store: Store.APP_STORE,
  country: 'us',
  appName: 'Paws',
  title: 'Paws',
  subtitle: 'Daily care for every animal',
  keywordField:
    'groomer,kennel,leash,collar,treats,puppy,kitten,vet,adopt,shelter,training,petshop',
  description: 'Paws keeps every pet happy.',
  keywords: [{ text: 'dog walker' }, { text: 'pet sitter' }],
};

const G7: ListingCase = {
  store: Store.GOOGLE_PLAY,
  country: 'us',
  appName: 'Shield VPN',
  title: 'Shield VPN',
  shortDescription: 'Private browsing on any network.',
  description: 'Shield VPN keeps your connection private.',
  keywords: [{ text: 'secure vpn' }],
  volatileKeywords: ['secure vpn'],
};

const G8: ListingCase = {
  store: Store.GOOGLE_PLAY,
  country: 'us',
  appName: 'Widget Kit',
  title: 'Widget Kit',
  shortDescription: 'Home screen layouts for every mood.',
  description: 'Widget Kit has the best widgets for your home screen.',
  keywords: [{ text: 'best widgets', position: 14, daysInBand: 7 }],
};

const K1: ListingCase = {
  store: Store.GOOGLE_PLAY,
  country: 'us',
  appName: 'Budget',
  title: 'Budget Planner & Money Tracker',
  shortDescription:
    'A budget planner and money tracker for bills, savings goals and spending.',
  description: 'Budget is a budget planner and money tracker.',
  keywords: [{ text: 'budget planner' }, { text: 'money tracker' }],
};

const K2: ListingCase = {
  store: Store.GOOGLE_PLAY,
  country: 'us',
  appName: 'Shield VPN',
  title: 'Shield VPN',
  shortDescription: 'Private browsing on any network.',
  description: 'Shield VPN keeps your connection private.',
  keywords: [{ text: 'nordvpn', keywordClass: 'competitorBrand' }],
};

const C1: ListingCase = {
  store: Store.GOOGLE_PLAY,
  country: 'us',
  appName: 'Lumen',
  title: 'Lumen',
  shortDescription: 'Maps of the sky for stargazers.',
  description: 'Lumen maps the night for you.',
  keywords: [{ text: 'night sky' }, { text: 'night moon' }],
};

const C2: ListingCase = {
  store: Store.APP_STORE,
  country: 'us',
  appName: 'Coins',
  title: 'Coins',
  subtitle: '',
  keywordField: '',
  description: 'Coins keeps your money in order.',
  keywords: [{ text: 'budget planner' }, { text: 'budget tracker tools' }],
};

const C3: ListingCase = {
  store: Store.GOOGLE_PLAY,
  country: 'us',
  appName: 'Paws',
  title: 'Paws',
  shortDescription: 'Happy days for every animal you love.',
  description: 'Paws has pet food plans for you.',
  keywords: [
    { text: 'pet care' },
    { text: 'pet food', position: 14, daysInBand: 7 },
  ],
};

describe('listing advice the next run keeps', () => {
  it('I7 and K1: an optimised listing opens no listing action and detects the same twice', () => {
    const context = contextOf(K1, NOW);

    expect(
      detectActions(context, NOW).filter((action) =>
        LISTING_RULES.includes(action.rule),
      ),
    ).toEqual([]);
    expect(detectionIsStable(context, NOW)).toEqual([]);
  });

  it.each([
    ['C1: two Google Play phrases sharing a word', C1],
    ['C2: two App Store phrases sharing a word', C2],
    ['C3: an add and a push sharing a word', C3],
  ])(
    '%s are advised so that applying both repeats no word',
    (_name, listing) => {
      expect(allAtOnceHolds(listing, NOW)).toEqual([]);
      expect(adviceSettles(listing, NOW)).toEqual([]);
    },
  );

  it('K2: a competitor brand keyword is never advised for the own listing', () => {
    expect(detectedFor(K2, 'keyword.add_uncovered', 'nordvpn')).toBeUndefined();
  });

  test('G1: the #971 listing advises a field the phrase fits, and the short description gains no title repeat', () => {
    expect(
      adviceFailures(G1, 'keyword.add_uncovered', 'keywordb keywordc'),
    ).toEqual([]);
    const placements = evidenceOf(
      detectedFor(G1, 'keyword.add_uncovered', 'keywordb keywordc'),
    ).placements;
    expect(placements).toEqual([
      expect.objectContaining({ field: 'description', room: true }),
    ]);
  });

  test('G2: a Google Play policy term is advised for the full description only, and the action resolves', () => {
    expect(adviceFailures(G2, 'keyword.add_uncovered', 'free vpn')).toEqual([]);
    expect(
      evidenceOf(
        detectedFor(G2, 'keyword.add_uncovered', 'free vpn'),
      ).placements?.map((placement) => placement.field),
    ).toEqual(['description']);
  });

  test('G3: the App Store advice adds only the word the title lacks, with no title repeat', () => {
    expect(adviceFailures(G3, 'keyword.add_uncovered', 'photo editor')).toEqual(
      [],
    );
    const placements = evidenceOf(
      detectedFor(G3, 'keyword.add_uncovered', 'photo editor'),
    ).placements;
    expect(placements?.map((placement) => placement.words)).toEqual(
      placements?.map(() => 'editor'),
    );
    expect(placements?.[0]).toMatchObject({ room: true });
  });

  test('G4: a generic word keeps the phrase out of the keyword field and in the subtitle', () => {
    expect(adviceFailures(G4, 'keyword.add_uncovered', 'camera app')).toEqual(
      [],
    );
    expect(
      evidenceOf(detectedFor(G4, 'keyword.add_uncovered', 'camera app'))
        .placements,
    ).toEqual([
      expect.objectContaining({ field: 'subtitle', words: 'camera app' }),
    ]);
  });

  test('G5: on the App Store a phrase longer than the subtitle goes to the keyword field', () => {
    expect(
      adviceFailures(G5_APP_STORE, 'keyword.add_uncovered', G5_TEXT),
    ).toEqual([]);
    expect(
      evidenceOf(
        detectedFor(G5_APP_STORE, 'keyword.add_uncovered', G5_TEXT),
      ).placements?.map((placement) => placement.field),
    ).toEqual(['keywordField']);
  });

  test('G5: on Google Play a phrase longer than the title goes to the short description', () => {
    expect(adviceFailures(G5_PLAY, 'keyword.add_uncovered', G5_TEXT)).toEqual(
      [],
    );
    expect(
      evidenceOf(detectedFor(G5_PLAY, 'keyword.add_uncovered', G5_TEXT))
        .placements?.[0],
    ).toMatchObject({ field: 'shortDescription', room: true });
  });

  test('G6: two keywords never claim the same free characters of one field', () => {
    expect(adviceFailures(G6, 'keyword.add_uncovered', 'dog walker')).toEqual(
      [],
    );
    const rooms = ['dog walker', 'pet sitter'].map(
      (keyword) =>
        evidenceOf(
          detectedFor(G6, 'keyword.add_uncovered', keyword),
        ).placements?.find((placement) => placement.field === 'keywordField')
          ?.room,
    );
    expect(rooms.sort()).toEqual([false, true]);
  });

  test('G7: a volatile keyword is held instead of advised, and its open action stays open', () => {
    const action = detectedFor(G7, 'keyword.add_uncovered', 'secure vpn');
    expect(action?.withheld).toBe(true);
    expect(evidenceOf(action).heldBy).toBe('serp.hold_volatile');
    expect(
      everyKeywordActionPlaced(detectActions(contextOf(G7, NOW), NOW)),
    ).toEqual([]);
  });

  test('G8: a Google Play policy term phrase is held from the strong fields instead of pushed into them', () => {
    const action = detectedFor(G8, 'keyword.push_to_top10', 'best widgets');
    expect(adviceSettles(G8, NOW)).toEqual([]);
    expect(action?.withheld).toBe(true);
    expect(evidenceOf(action).blockedBy).toEqual(['policy-term']);
  });
});
