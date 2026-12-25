import {
  countChars,
  KeywordAddUncoveredEvidence,
  MetadataField,
  STORE_FIELD_LIMITS,
} from '@asobeast/shared';
import { Store } from '@prisma/client';
import { detectActions, PreviewedAction } from '../action-preview';
import {
  adviceSettles,
  allAtOnceHolds,
  applyAll,
  appliedActionResolves,
  detectionIsStable,
  everyKeywordActionPlaced,
  noLostCoverage,
  noNewErrors,
} from './advice-invariants.fixture';
import { draftFor, swappedListing } from './apply-advice.fixture';
import {
  appliedListing,
  CASE_STORE_APP_ID,
  caseKeywordId,
  contextOf,
  derivedClassOf,
  draftedContextOf,
  ListingCase,
} from './listing-case.fixture';

const NOW = new Date('2026-12-08T12:00:00Z');

const LISTING_RULES = [
  'keyword.add_uncovered',
  'keyword.push_to_top10',
  'metadata.fix_lint',
];

const limitOf = (field: MetadataField): number => {
  const limit = STORE_FIELD_LIMITS.APP_STORE[field]?.limit;
  if (limit === undefined) throw new Error(`the App Store has no ${field}`);
  return limit;
};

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

const G5_APP_STORE_TEXT = 'learn spanish vocabulary flashcards';

const G5_APP_STORE: ListingCase = {
  store: Store.APP_STORE,
  country: 'us',
  appName: 'Lingo',
  title: 'Lingo',
  subtitle: '',
  keywordField: 'widget',
  description: 'Lingo makes daily practice easy.',
  keywords: [{ text: G5_APP_STORE_TEXT }],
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

const G17: ListingCase = {
  store: Store.GOOGLE_PLAY,
  country: 'us',
  appName: 'Zillow',
  title: 'Zillow: Homes for Sale & Rent',
  shortDescription: 'Find homes for sale and rent near you',
  description: 'Zillow helps you find homes for sale and rent.',
  keywords: [{ text: 'homes for sale', position: 18, daysInBand: 7 }],
};

const G18: ListingCase = {
  store: Store.APP_STORE,
  country: 'ru',
  appName: 'Gosuslugi',
  title: 'Gosuslugi — государство рядом',
  subtitle: 'Госуслуги: для всех граждан РФ',
  description: 'Gosuslugi',
  keywords: [{ text: 'паспорт онлайн', position: 10 }],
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

const ZYNGA = [
  {
    title: 'Classic Words With Friends',
    developer: 'Zynga',
    storeAppId: 'com.zynga.words',
  },
  {
    title: 'Words With Friends Word Game',
    developer: 'Zynga',
    storeAppId: 'com.zynga.words3',
  },
  {
    title: 'Snap Assist for WWF',
    developer: 'Firecracker Software LLC',
    storeAppId: 'com.firecracker.snap',
  },
];

const SCOPELY = {
  title: 'Scrabble® GO – Fun with Words!',
  developer: 'Scopely',
  storeAppId: 'com.pieyel.scrabble',
};

const SCRABBLE_LEADERS = [
  SCOPELY,
  {
    title: 'Classic Words Solo',
    developer: 'Lulo Apps',
    storeAppId: 'com.lulo.classicwords',
  },
  {
    title: 'Easy Words - Word Puzzle Games',
    developer: 'Easybrain',
    storeAppId: 'com.easybrain.words',
  },
];

const K3: ListingCase = {
  store: Store.GOOGLE_PLAY,
  country: 'us',
  appName: 'Wordscapes',
  developer: 'PeopleFun',
  title: 'Wordscapes: Word puzzle game',
  shortDescription: 'Train your brain with word puzzles every day',
  description: 'Wordscapes is a word puzzle game for everyone.',
  keywords: [
    { text: 'words with friends', search: { relevance: 0.38, leaders: ZYNGA } },
    { text: 'scrabble', search: { relevance: 0.1, leaders: SCRABBLE_LEADERS } },
    {
      text: 'word scapes',
      search: {
        relevance: 0.2,
        leaders: [
          {
            title: 'Wordscapes: Word puzzle game',
            developer: 'PeopleFun',
            storeAppId: CASE_STORE_APP_ID,
          },
        ],
      },
    },
    {
      text: 'crossword puzzle',
      search: {
        relevance: 0.2,
        leaders: [
          {
            title: 'Crossword Puzzle Daily',
            developer: 'Studio A',
            storeAppId: 'com.a.crossword',
          },
          {
            title: 'Crossword Puzzle Pro',
            developer: 'Studio B',
            storeAppId: 'com.b.crossword',
          },
        ],
      },
    },
  ],
};

const C4: ListingCase = {
  store: Store.APP_STORE,
  country: 'tr',
  appName: 'Gündem',
  title: 'Gündem Haber',
  subtitle: 'Son dakika',
  keywordField: 'haber,spor',
  description: 'Gündem haberleri her gün.',
  keywords: [{ text: 'türkiye' }, { text: 'turkiye' }],
};

const K4: ListingCase = {
  store: Store.GOOGLE_PLAY,
  country: 'vn',
  appName: 'MoMo',
  title: 'MoMo: Chuyển tiền & Thanh toán',
  shortDescription: 'Chuyển tiền nhanh, thanh toán hóa đơn mọi lúc.',
  description: 'MoMo giúp bạn chuyển tiền và thanh toán hóa đơn.',
  keywords: [
    { text: 'ví điện tử', position: 1 },
    { text: 'vi dien tu', position: 5 },
  ],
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
  keywordField: 'widget',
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

const G9: ListingCase = {
  store: Store.APP_STORE,
  country: 'us',
  appName: 'Tinder',
  title: 'Tinder Dating App: Date & Chat',
  subtitle: 'Meet new people nearby',
  keywordField: 'match,singles',
  description: 'Tinder helps you meet people.',
  keywords: [{ text: 'dating apps', position: 3 }],
};

const notablyCase = (keyword: string): ListingCase => ({
  store: Store.APP_STORE,
  country: 'us',
  appName: 'Notably',
  title: 'Notably',
  subtitle: 'Write, plan and organize',
  keywordField: 'habit,journal',
  description: 'Notably keeps your notes in one place.',
  keywords: [{ text: keyword }],
});

const G10 = notablyCase('to do list');
const G11 = notablyCase("kid's planner");
const G12 = notablyCase('free notes');
const G19 = notablyCase('do not disturb');

const G20: ListingCase = {
  store: Store.GOOGLE_PLAY,
  country: 'us',
  appName: 'Free Fire',
  title: 'Free Fire',
  shortDescription: 'Battle royale on mobile with friends.',
  description: 'Free Fire is a battle royale game.',
  ownNames: ['Garena', 'com', 'dts', 'freefireth'],
  keywords: [{ text: 'battle royale' }],
};

const rankedCase = (position: number): ListingCase => ({
  ...notablyCase('occasion'),
  keywords: [{ text: 'occasion', position, daysInBand: 7 }],
});

const G23 = rankedCase(1);

const G22: ListingCase = {
  store: Store.APP_STORE,
  country: 'jp',
  appName: 'Kakeibo',
  title: '家計簿アプリ',
  subtitle: '',
  keywordField: 'widget',
  description: 'Kakeibo keeps your money in order.',
  keywords: [{ text: '家計簿 貯金' }],
};
const G19b = notablyCase('will maker');

const G25: ListingCase = {
  store: Store.APP_STORE,
  country: 'us',
  appName: 'Lumen',
  title: 'Lumen',
  subtitle: '',
  keywordField: '',
  description: 'Lumen edits your photos and videos.',
  keywords: [{ text: 'new photo' }, { text: 'new video' }],
};

const PAID_SCANNER: ListingCase = {
  store: Store.GOOGLE_PLAY,
  country: 'us',
  appName: 'QR Code & Barcode Scanner PRO',
  title: 'QR Code & Barcode Scanner PRO',
  shortDescription: 'Scan and create codes on the go, with no ads.',
  description: 'Scan any code in a second.',
  price: 9.99,
  keywords: [{ text: 'free qr scanner' }],
};

const AD_SUPPORTED_SUDOKU: ListingCase = {
  store: Store.GOOGLE_PLAY,
  country: 'us',
  appName: 'Sudoku.com - Sudoku Puzzle',
  title: 'Sudoku.com - Sudoku Puzzle',
  shortDescription:
    'Sudoku puzzle games with number challenges for brain and logic training!',
  description: 'Train your brain with a new challenge every day.',
  adFree: false,
  keywords: [{ text: 'free sudoku no ads', position: 5 }],
};

const WIRE_VPN: ListingCase = {
  store: Store.APP_STORE,
  country: 'us',
  appName: 'WireVPN',
  title: 'WireVPN: Fast VPN Proxy',
  subtitle: '',
  keywordField: 'tunnel',
  description: 'WireVPN keeps your browsing private.',
  keywords: [{ text: 'best vpn' }],
};

const G26: ListingCase = {
  store: Store.GOOGLE_PLAY,
  country: 'us',
  appName: 'Clipster',
  title: 'Clipster Studio Edit and Share',
  shortDescription: 'Cut, trim and share your clips.',
  description: 'Clipster puts your clips together.',
  keywords: [
    { text: 'video editor', opportunity: 90, volume: 90 },
    { text: 'video maker', opportunity: 50, volume: 50 },
  ],
};

const C5: ListingCase = {
  store: Store.APP_STORE,
  country: 'de',
  appName: 'Lumio',
  title: 'Lumio Foto Editor und Kamera',
  subtitle: 'Bilder schneiden und teilen',
  keywordField:
    'kamera,foto,bild,filter,effekt,collage,rahmen,sticker,text,schrift,farbe,licht,kontrast,glanz',
  description: 'Lumio bearbeitet deine Fotos.',
  keywords: [{ text: 'zoom' }],
  market: { country: 'at', keywords: [{ text: 'blur' }] },
};

const G13: ListingCase = {
  store: Store.APP_STORE,
  country: 'us',
  appName: 'Kuda',
  title: 'Kuda',
  subtitle: 'Send cash and pay bills fast',
  keywordField: 'bank,money,transfer',
  description: 'Kuda is a bank for everyone.',
  keywords: [{ text: 'loan app' }],
};

const pushCase = (
  title: string,
  subtitle: string,
  keywordField: string,
  keywords: ListingCase['keywords'],
): ListingCase => ({
  store: Store.APP_STORE,
  country: 'us',
  appName: title.split(':')[0],
  title,
  subtitle,
  keywordField,
  description: 'Plan your days and keep your notes in one place.',
  keywords,
});

const G21 = pushCase(
  'Photo Lab: Collage and Frames',
  '',
  'photo editor,retouch',
  [{ text: 'photo editor', position: 14, daysInBand: 7 }],
);

const G24: ListingCase = {
  ...pushCase('Notably: Notes, Tasks, AI', 'Write and plan', 'journal', [
    { text: 'habit tracker', position: 14, daysInBand: 7 },
  ]),
  moved: ['habit tracker'],
};

const G28: ListingCase = {
  store: Store.APP_STORE,
  country: 'us',
  appName: 'Penny',
  provenName: 'penny',
  title: 'Penny: Simple Wallet And Notes',
  subtitle: 'Credit cards and quick reports',
  keywordField:
    'forecast,statement,accounts,ledger,receipts,invoices,salary,pension,mortgage,savings,holiday,trips',
  description: 'Penny keeps your money in order.',
  keywords: [
    { text: 'credit cards', position: 14, opportunity: 40 },
    { text: 'budget planner', opportunity: 90 },
    { text: 'expense tracker', opportunity: 80 },
    { text: 'bill reminder', opportunity: 70 },
    { text: 'loan calculator', opportunity: 60 },
  ],
};

const FULL_FIELD =
  'forecast,statement,accounts,ledger,receipts,invoices,salary,pension,mortgage,savings,holiday,trips';

const G29: ListingCase = {
  ...G28,
  appName: 'Goals: Routine Log - Habitify',
  provenName: 'habitify',
  title: 'Goals: Routine Log - Habitify',
  subtitle: 'Streaks, mood and daily checks',
  keywordField: FULL_FIELD,
  keywords: [
    { text: 'mood', position: 6, opportunity: 20 },
    { text: 'daily checks', position: 9, opportunity: 20 },
    { text: 'bedtime', opportunity: 90 },
    { text: 'fasting', opportunity: 80 },
    { text: 'calendar', opportunity: 70 },
  ],
};

const G30: ListingCase = {
  ...G28,
  appName: 'Penny',
  title: 'Penny: Network Scanner And Log',
  subtitle: 'WiFi Analyzer To-Do Lists Pro',
  keywordField: FULL_FIELD,
  keywords: [
    { text: 'wi-fi analyzer', position: 3, opportunity: 20 },
    { text: 'to-do lists', position: 8, opportunity: 20 },
    { text: 'router', opportunity: 90 },
    { text: 'ping', opportunity: 80 },
    { text: 'ports', opportunity: 70 },
  ],
};

const G31: ListingCase = {
  ...G28,
  appName: 'Photo Editor - Pixel Lab',
  provenName: undefined,
  title: 'Photo Editor - Pixel Lab',
  subtitle: 'Retouch selfies, crop pictures',
  keywordField: FULL_FIELD,
  description: 'Edit your pictures in one place.',
  keywords: [
    { text: 'retouch', position: 5, opportunity: 20 },
    { text: 'selfies', position: 8, opportunity: 20 },
    { text: 'crop pictures', position: 12, opportunity: 20 },
    { text: 'collage', opportunity: 90 },
    { text: 'stickers', opportunity: 80 },
  ],
};

const G14 = pushCase(
  'Notably: Notes, Tasks, AI',
  'Write and plan',
  'habit,tracker,journal',
  [{ text: 'habit tracker', position: 14, daysInBand: 7 }],
);

const G15 = pushCase('Coins', 'Simple money', 'budget,planner,savings', [
  { text: 'budget planner', position: 14, daysInBand: 7 },
]);

const G16 = pushCase(
  'Notably: Notes, Tasks, AI',
  'Write, plan and organize',
  'habit,tracker,journal',
  [
    { text: 'habit tracker', position: 14, daysInBand: 7 },
    { text: 'journal', position: 12, daysInBand: 7 },
  ],
);

const placedWords = (listing: ListingCase, keyword: string) =>
  evidenceOf(
    detectedFor(listing, 'keyword.add_uncovered', keyword),
  ).placements?.map(({ field, words }) => [field, words]);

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

  it('C5: two markets reading one localization spend its keyword field once', () => {
    const { listing } = applyAll(C5, detectActions(contextOf(C5, NOW), NOW));

    expect(countChars(listing.keywordField ?? '')).toBeLessThanOrEqual(100);
    expect(allAtOnceHolds(C5, NOW)).toEqual([]);
    expect(adviceSettles(C5, NOW)).toEqual([]);
  });

  it('K2: a competitor brand keyword is never advised for the own listing', () => {
    expect(detectedFor(K2, 'keyword.add_uncovered', 'nordvpn')).toBeUndefined();
  });

  it('K3: a competitor brand read from the search leaders is never advised for the own listing', () => {
    expect(
      detectedFor(K3, 'keyword.add_uncovered', 'words with friends'),
    ).toBeUndefined();
    expect(
      detectedFor(K3, 'keyword.add_uncovered', 'scrabble'),
    ).toBeUndefined();
    expect(derivedClassOf(K3, 'words with friends')).toBe('competitorBrand');
    expect(derivedClassOf(K3, 'scrabble')).toBe('competitorBrand');
    expect(derivedClassOf(K3, 'word scapes')).toBe('ownBrand');
    expect(derivedClassOf(K3, 'crossword puzzle')).toBe('generic');
    const crossword = detectedFor(
      K3,
      'keyword.add_uncovered',
      'crossword puzzle',
    );
    expect(crossword).toBeDefined();
    expect(crossword?.withheld).toBeFalsy();
  });

  it('K5: a possible brand is asked about before any field is named', () => {
    const listing: ListingCase = {
      ...K2,
      keywords: [{ text: 'obsidian', possibleBrand: true }],
    };
    const actions = detectActions(contextOf(listing, NOW), NOW);
    const asked = detectedFor(listing, 'keyword.add_uncovered', 'obsidian');

    expect(asked?.withheld).toBeFalsy();
    expect(evidenceOf(asked)).toMatchObject({ blockedBy: ['possible-brand'] });
    expect(everyKeywordActionPlaced(actions)).toEqual([]);
    expect(applyAll(listing, actions).applied).toBe(0);
  });

  it('K4: no spelling of a keyword is advised while its accented spelling ranks first', () => {
    const adds = detectActions(contextOf(K4, NOW), NOW).filter(
      (action) => action.rule === 'keyword.add_uncovered',
    );
    expect(adds).toEqual([]);
    expect(detectionIsStable(contextOf(K4, NOW), NOW)).toEqual([]);
  });

  it('C4: two spellings of one word are advised once, and applying it leaves no advice for the other', () => {
    const liveAdds = (listing: ListingCase) =>
      detectActions(contextOf(listing, NOW), NOW)
        .filter(
          (action) =>
            action.rule === 'keyword.add_uncovered' && !action.withheld,
        )
        .map((action) => action.keywordId);
    expect(liveAdds(C4)).toEqual([caseKeywordId('türkiye')]);
    expect(adviceFailures(C4, 'keyword.add_uncovered', 'türkiye')).toEqual([]);
    expect(liveAdds({ ...C4, title: 'Türkiye Haber' })).toEqual([]);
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

  test('G4: a generic word is left out of the advice', () => {
    expect(adviceFailures(G4, 'keyword.add_uncovered', 'camera app')).toEqual(
      [],
    );
    expect(placedWords(G4, 'camera app')).toEqual([['subtitle', 'camera']]);
  });

  test('G5: on the App Store a phrase longer than the subtitle goes to the keyword field', () => {
    expect(
      adviceFailures(G5_APP_STORE, 'keyword.add_uncovered', G5_APP_STORE_TEXT),
    ).toEqual([]);
    expect(
      evidenceOf(
        detectedFor(G5_APP_STORE, 'keyword.add_uncovered', G5_APP_STORE_TEXT),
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
    const advised = ['dog walker', 'pet sitter'].map((keyword) =>
      (
        evidenceOf(detectedFor(G6, 'keyword.add_uncovered', keyword))
          .placements ?? []
      ).map(({ field, room }) => [field, room]),
    );
    expect(advised).toEqual([[['keywordField', true]], [['subtitle', false]]]);
  });

  test('G28: a full listing swaps one keyword per field, keeps the stronger ones and settles', () => {
    const swapsOf = (listing: ListingCase) =>
      detectActions(contextOf(listing, NOW), NOW)
        .filter(
          (action) =>
            action.rule === 'keyword.add_uncovered' && !action.withheld,
        )
        .map(({ keywordId, evidence }) => {
          const placement = (evidence as KeywordAddUncoveredEvidence)
            .placements?.[0];
          if (!keywordId || !placement) throw new Error('advice without words');
          return { keywordId, placement };
        });
    const fields = swapsOf(G28).map(({ placement }) => placement.field);

    expect(fields).toContain('keywordField');
    expect(new Set(fields).size).toBe(fields.length);

    let listing = G28;
    const reached = new Set<string>();
    for (let release = 0; release < 6; release += 1) {
      const swaps = swapsOf(listing);
      if (swaps.length === 0) break;
      for (const { keywordId, placement } of swaps) {
        expect(reached).not.toContain(keywordId);
        listing = swappedListing(listing, placement, limitOf(placement.field));
        reached.add(keywordId);
      }
    }

    expect(swapsOf(listing)).toEqual([]);
    expect(listing.title).toContain('Penny');
    expect(listing.subtitle).toContain('Credit cards');
    expect(reached).toContain(caseKeywordId('budget planner'));
  });

  test.each([
    ['G28', G28, [/Penny/, /Credit cards/]],
    ['G29', G29, [/Goals/, /Habitify/, /mood/, /daily checks/]],
    ['G30', G30, [/Penny/, /WiFi Analyzer/, /To-Do Lists/]],
  ])(
    '%s: a swap that gives up the costliest word it may still loses no keyword',
    (_name, listing, survives) => {
      const before = contextOf(listing, NOW);
      const swaps = [...before.apps[0].placements.values()]
        .flat()
        .filter(({ room, blockedBy }) => !room && blockedBy.length === 0);

      for (const placement of swaps) {
        const after = swappedListing(
          listing,
          placement,
          limitOf(placement.field),
        );
        expect(noLostCoverage(before, contextOf(after, NOW))).toEqual([]);
        survives.forEach((text) =>
          expect(`${after.title} ${after.subtitle}`).toMatch(text),
        );
      }
      expect(new Set(swaps.map(({ field }) => field))).toEqual(
        new Set(['title', 'subtitle', 'keywordField']),
      );
    },
  );

  test('G31: no swap gives up a brand the title does not prove', () => {
    const titles = [...contextOf(G31, NOW).apps[0].placements.values()]
      .flat()
      .filter(({ field, room }) => field === 'title' && !room);

    expect(titles).not.toHaveLength(0);
    titles.forEach(({ keeps, blockedBy }) => {
      expect(keeps).toEqual(['photo', 'editor', 'pixel', 'lab']);
      expect(blockedBy).toEqual(['nothing-to-replace']);
    });
  });

  test('G7: a volatile keyword is held instead of advised, and its open action stays open', () => {
    const action = detectedFor(G7, 'keyword.add_uncovered', 'secure vpn');
    expect(action?.withheld).toBe(true);
    expect(evidenceOf(action).heldBy).toBe('serp.hold_volatile');
    expect(
      everyKeywordActionPlaced(detectActions(contextOf(G7, NOW), NOW)),
    ).toEqual([]);
  });

  test('G9: a plural of a title word and a generic word count as covered', () => {
    expect(
      detectedFor(G9, 'keyword.add_uncovered', 'dating apps'),
    ).toBeUndefined();
    expect(
      detectedFor(G9, 'keyword.push_to_top10', 'dating apps'),
    ).toBeUndefined();
  });

  test.each([
    ['G10', G10, 'to do list', ['do', 'list']],
    ['G11', G11, "kid's planner", ['kid', 'planner']],
  ])(
    '%s: function words and apostrophe fragments are left out of the advice',
    (_name, listing, keyword, words) => {
      expect(adviceFailures(listing, 'keyword.add_uncovered', keyword)).toEqual(
        [],
      );
      expect(
        placedWords(listing, keyword)?.map(([, added]) => added.split(/[ ,]/)),
      ).toEqual([words]);
    },
  );

  test('G19: the content words of do not disturb are all advised', () => {
    expect(
      adviceFailures(G19, 'keyword.add_uncovered', 'do not disturb'),
    ).toEqual([]);
    expect(placedWords(G19, 'do not disturb')).toEqual([
      ['keywordField', 'do,not,disturb'],
    ]);

    const willMaker = detectedFor(G19b, 'keyword.add_uncovered', 'will maker');
    expect(willMaker).toBeDefined();
    expect(willMaker?.withheld).toBeFalsy();
    expect(
      placedWords(G19b, 'will maker')?.every(([, words]) =>
        words.split(/[ ,]/).includes('will'),
      ),
    ).toBe(true);
  });

  test('G20: a Google Play title that is the name of the app opens no lint action', () => {
    const lintActions = (listing: ListingCase) =>
      detectActions(contextOf(listing, NOW), NOW).filter(
        (action) => action.rule === 'metadata.fix_lint',
      );

    expect(lintActions(G20)).toEqual([]);
    expect(adviceSettles(G20, NOW)).toEqual([]);
    expect(
      lintActions({ ...G20, ownNames: undefined }).map(
        (action) => action.discriminator,
      ),
    ).toEqual(['title']);
  });

  test('G23: a keyword that ranks in the top three is not advised', () => {
    expect(
      detectedFor(G23, 'keyword.add_uncovered', 'occasion'),
    ).toBeUndefined();
    expect(
      detectedFor(rankedCase(3), 'keyword.add_uncovered', 'occasion'),
    ).toBeUndefined();
    const fourth = detectedFor(
      rankedCase(4),
      'keyword.add_uncovered',
      'occasion',
    );
    expect(fourth).toBeDefined();
    expect(fourth?.withheld).toBeFalsy();
    expect(
      adviceFailures(rankedCase(4), 'keyword.add_uncovered', 'occasion'),
    ).toEqual([]);
  });

  test('G21: a push strengthens a keyword with the word the other strong field lacks', () => {
    expect(
      adviceFailures(G21, 'keyword.push_to_top10', 'photo editor'),
    ).toEqual([]);
    expect(
      evidenceOf(detectedFor(G21, 'keyword.push_to_top10', 'photo editor'))
        .placements?.[0],
    ).toMatchObject({
      field: 'subtitle',
      words: 'editor',
      room: true,
      removes: { field: 'keywordField', words: 'editor' },
    });
    expect(
      detectedFor(
        appliedListing(G21, { subtitle: 'editor' }),
        'keyword.push_to_top10',
        'photo editor',
      ),
    ).toBeUndefined();
    expect(
      detectedFor(
        appliedListing(G21, {
          subtitle: 'editor',
          keywordField: 'photo,retouch',
        }),
        'keyword.push_to_top10',
        'photo editor',
      ),
    ).toBeUndefined();
  });

  test('G24: a keyword whose push move is unreleased is held, not advised back', () => {
    const held = detectedFor(G24, 'keyword.add_uncovered', 'habit tracker');
    expect(held?.withheld).toBe(true);
    expect(evidenceOf(held).blockedBy).toEqual(['move-unreleased']);
    expect(evidenceOf(held).placements).toBeUndefined();
    expect(
      everyKeywordActionPlaced(detectActions(contextOf(G24, NOW), NOW)),
    ).toEqual([]);
    const live = detectedFor(
      { ...G24, moved: undefined },
      'keyword.add_uncovered',
      'habit tracker',
    );
    expect(live?.withheld).toBeFalsy();
    expect(evidenceOf(live).placements?.length).toBeGreaterThan(0);
  });

  test('a paid app is never told to call itself free', () => {
    const advised = (listing: ListingCase) =>
      actionFor(
        detectActions(contextOf(listing, NOW), NOW),
        'keyword.add_uncovered',
        'free qr scanner',
      );

    expect(advised(PAID_SCANNER)?.withheld).toBe(true);
    expect(advised(PAID_SCANNER)?.evidence).toMatchObject({
      blockedBy: expect.arrayContaining(['price-term']) as string[],
    });
    expect(advised({ ...PAID_SCANNER, price: 0 })?.withheld).toBeFalsy();
  });

  test('an app that shows ads is never told to promise none', () => {
    const advised = (listing: ListingCase) =>
      actionFor(
        detectActions(contextOf(listing, NOW), NOW),
        'keyword.add_uncovered',
        'free sudoku no ads',
      );

    expect(advised(AD_SUPPORTED_SUDOKU)?.withheld).toBe(true);
    expect(advised(AD_SUPPORTED_SUDOKU)?.evidence).toMatchObject({
      blockedBy: expect.arrayContaining(['ads-claim']) as string[],
    });
    expect(
      advised({ ...AD_SUPPORTED_SUDOKU, adFree: true })?.withheld,
    ).toBeFalsy();
  });

  test('a claim nobody can verify goes only into the keyword field', () => {
    expect(
      adviceFailures(WIRE_VPN, 'keyword.add_uncovered', 'best vpn'),
    ).toEqual([]);
    expect(placedWords(WIRE_VPN, 'best vpn')).toEqual([
      ['keywordField', 'best'],
    ]);
  });

  test('a word the listing spells with an accent is not advised without it', () => {
    const qibla: ListingCase = {
      store: Store.GOOGLE_PLAY,
      country: 'tr',
      appName: 'Ezan Vakti Qam',
      title: 'Ezan Vakti Qam',
      shortDescription: 'Kıble pusulası ve namaz saatleri',
      description: 'Her gün namaz saatleri.',
      keywords: [{ text: 'kible' }, { text: 'tesbih' }],
    };

    expect(
      detectedFor(qibla, 'keyword.add_uncovered', 'kible'),
    ).toBeUndefined();
    expect(detectedFor(qibla, 'keyword.add_uncovered', 'tesbih')).toBeDefined();
  });

  test('G25: a store word two keywords share is planned once', () => {
    const { listing } = applyAll(G25, detectActions(contextOf(G25, NOW), NOW));
    const subtitleWords = (listing.subtitle ?? '').split(/\s+/);

    expect(subtitleWords.filter((word) => word === 'new')).toHaveLength(1);
    expect(allAtOnceHolds(G25, NOW)).toEqual([]);
  });

  test('G26: a play keyword the plan moves off the short description goes to the description', () => {
    const { listing } = applyAll(G26, detectActions(contextOf(G26, NOW), NOW));
    const [app] = contextOf(listing, NOW).apps;

    expect(listing.title).toBe(G26.title);
    expect(app.coverage.filter((row) => row.uncovered)).toEqual([]);
    expect(allAtOnceHolds(G26, NOW)).toEqual([]);
  });

  test('G22: a spaceless word the title holds is not advised again', () => {
    expect(adviceFailures(G22, 'keyword.add_uncovered', '家計簿 貯金')).toEqual(
      [],
    );
    expect(placedWords(G22, '家計簿 貯金')).toEqual([['subtitle', '貯金']]);
  });

  test('G12: free is never advised', () => {
    expect(adviceFailures(G12, 'keyword.add_uncovered', 'free notes')).toEqual(
      [],
    );
    expect(
      placedWords(G12, 'free notes')?.every(
        ([, words]) => !words.split(/[ ,]/).includes('free'),
      ),
    ).toBe(true);
  });

  test('G13: the generic word of loan app stays out of the keyword field', () => {
    expect(adviceFailures(G13, 'keyword.add_uncovered', 'loan app')).toEqual(
      [],
    );
    expect(placedWords(G13, 'loan app')).toEqual([['keywordField', 'loan']]);
  });

  test.each([
    ['G14', G14, 'habit tracker', 'habit,tracker', 'subtitle'],
    ['G15', G15, 'budget planner', 'budget,planner', 'title'],
  ])(
    '%s: an App Store push moves the words from the keyword field to a strong field',
    (_name, listing, keyword, moved, field) => {
      expect(adviceFailures(listing, 'keyword.push_to_top10', keyword)).toEqual(
        [],
      );
      expect(
        evidenceOf(detectedFor(listing, 'keyword.push_to_top10', keyword))
          .placements?.[0],
      ).toMatchObject({
        field,
        words: keyword,
        room: true,
        removes: { field: 'keywordField', words: moved },
      });
    },
  );

  test('G16: no push is held for repeating the words it moves', () => {
    for (const keyword of ['habit tracker', 'journal']) {
      const action = detectedFor(G16, 'keyword.push_to_top10', keyword);
      expect(
        (evidenceOf(action).blockedBy ?? []).filter((block) =>
          block.startsWith('repeats-'),
        ),
      ).toEqual([]);
    }
  });

  test('G17: a Google Play policy term that makes no claim opens no lint action', () => {
    const actions = detectActions(contextOf(G17, NOW), NOW);
    expect(
      actions.filter((action) => action.rule === 'metadata.fix_lint'),
    ).toEqual([]);
    expect(adviceSettles(G17, NOW)).toEqual([]);
  });

  test('G18: a keyword field asobeast has not seen saved takes no advice', () => {
    const action = detectedFor(G18, 'keyword.add_uncovered', 'паспорт онлайн');
    expect(action?.withheld).toBe(true);
    expect(evidenceOf(action).blockedBy).toEqual(['keyword-field-unsaved']);
    expect(
      (action?.evidence as { keywordFieldCharsFree?: number | null })
        .keywordFieldCharsFree,
    ).toBeNull();
    expect(adviceSettles(G18, NOW)).toEqual([]);
  });

  test('G8: a Google Play policy term phrase is held from the strong fields instead of pushed into them', () => {
    const action = detectedFor(G8, 'keyword.push_to_top10', 'best widgets');
    expect(adviceSettles(G8, NOW)).toEqual([]);
    expect(action?.withheld).toBe(true);
    expect(evidenceOf(action).blockedBy).toEqual(['policy-term']);
  });
});
