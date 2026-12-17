import { KeywordClass, SerpFlag } from '@asobeast/shared';
import { SerpLeader } from '../scoring/score-signals';
import { contentWords } from './brand-words';
import {
  BrandProfile,
  CATEGORY_NAME_COMPETITORS,
  ClassifiableKeyword,
  GENERIC_SERP_RELEVANCE,
  brandProfileOf,
  classifyKeyword,
  profileForListing,
  withTrackedRivalNames,
} from './keyword-class';

const OWN_LISTING = contentWords(
  'Forest: Stay Focused. Plant a tree and stay off your phone.',
);

const forestProfile = brandProfileOf({
  title: 'Forest: Stay Focused',
  developer: 'Seekrtech Inc.',
  competitorTitles: ['Todoist - To-Do List', 'Focus Timer: Pomodoro'],
});

type KeywordCase = Partial<Omit<ClassifiableKeyword, 'text'>> & {
  listingWords?: readonly string[];
};

const classOf = (
  text: string,
  { listingWords = OWN_LISTING, ...overrides }: KeywordCase = {},
  profile: BrandProfile = forestProfile,
) =>
  classifyKeyword(
    { text, flags: [], serpRelevance: null, ...overrides },
    profileForListing(profile, { words: listingWords, titles: [] }),
  );

const BRAND: SerpFlag[] = ['brand'];

describe('classifyKeyword on the worked examples', () => {
  it.each([
    ['forest', {}, 'ownBrand'],
    ['forest', { serpRelevance: 0.1 }, 'ownBrand'],
    ['forest app', {}, 'ownBrand'],
    ['seekrtech', {}, 'ownBrand'],
    ['todoist', { serpRelevance: 0.1 }, 'competitorBrand'],
    ['todoist alternative', { serpRelevance: 0.1 }, 'competitorBrand'],
    ['focus timer', { serpRelevance: 0.8 }, 'generic'],
    [
      'focus timer',
      { listingWords: contentWords('Forest: a focus timer for you') },
      'generic',
    ],
    ['focus timer', {}, 'competitorBrand'],
    ['geoguessr', { flags: BRAND, serpRelevance: 0.05 }, 'competitorBrand'],
    ['pomodoro timer', { serpRelevance: 0.7 }, 'generic'],
    ['the', {}, 'generic'],
  ] as const)('classifies %j with %j as %s', (text, overrides, expected) => {
    expect(classOf(text, overrides)).toBe(expected);
  });

  it('folds accents against an own name', () => {
    const profile = brandProfileOf({
      title: 'Cafe',
      developer: null,
      competitorTitles: [],
    });
    expect(classOf('café', {}, profile)).toBe('ownBrand');
  });
});

describe('the generic search page threshold', () => {
  it(`keeps a name match below ${GENERIC_SERP_RELEVANCE} and overrules it from it on`, () => {
    expect(classOf('forest', { serpRelevance: 0.49 })).toBe('ownBrand');
    expect(classOf('forest', { serpRelevance: GENERIC_SERP_RELEVANCE })).toBe(
      'generic',
    );
  });

  it('never overrules a name match when the brand flag is raised', () => {
    expect(classOf('forest', { flags: BRAND, serpRelevance: 0.49 })).toBe(
      'ownBrand',
    );
    expect(classOf('forest', { flags: BRAND, serpRelevance: 0.5 })).toBe(
      'ownBrand',
    );
  });

  it('never overrules an unscored keyword', () => {
    expect(classOf('forest', { serpRelevance: null })).toBe('ownBrand');
  });
});

describe('the competitor names', () => {
  const profileOf = (...competitorTitles: string[]) =>
    brandProfileOf({ title: null, developer: null, competitorTitles });

  it('reads a joined spelling of a competitor name that repeats a word', () => {
    expect(classOf('blablacar', {}, profileOf('Bla Bla Car: Rides'))).toBe(
      'competitorBrand',
    );
  });

  it('never matches a competitor lead longer than a name', () => {
    expect(
      classOf(
        'alpha beta gamma delta',
        {},
        profileOf('Alpha Beta Gamma Delta: x'),
      ),
    ).toBe('generic');
  });

  it(`drops a name ${CATEGORY_NAME_COMPETITORS} competitors share as a category word`, () => {
    expect(classOf('focus timer', {}, profileOf('Focus Timer: x'))).toBe(
      'competitorBrand',
    );
    expect(
      classOf(
        'focus timer',
        {},
        profileOf('Focus Timer: x', 'Focus Timer - y'),
      ),
    ).toBe('generic');
  });

  it('never reads the brand flag on a category word two competitors share', () => {
    const flagged = { flags: BRAND, serpRelevance: 0.1 };

    expect(
      classOf(
        'focus timer',
        flagged,
        profileOf('Focus Timer: x', 'Focus Timer - y'),
      ),
    ).toBe('generic');
  });

  it('never reads the brand flag on a competitor name the own listing uses', () => {
    expect(classOf('focus timer', { flags: BRAND, serpRelevance: 0.1 })).toBe(
      'competitorBrand',
    );
    expect(
      classOf('focus timer', {
        flags: BRAND,
        serpRelevance: 0.1,
        listingWords: contentWords('a focus timer for study'),
      }),
    ).toBe('generic');
  });

  it('checks the own name before a competitor with the same name', () => {
    const profile = brandProfileOf({
      title: 'Forest: x',
      developer: null,
      competitorTitles: ['Forest: y'],
    });
    expect(classOf('forest', {}, profile)).toBe('ownBrand');
  });
});

describe('how a keyword holds a name', () => {
  const profileOf = (title: string) =>
    brandProfileOf({ title: null, developer: null, competitorTitles: [title] });

  it('asks for the whole name, whatever else the keyword holds', () => {
    expect(classOf('geoguessr world', {}, profileOf('GeoGuessr'))).toBe(
      'competitorBrand',
    );
    expect(
      classOf('weather', {}, profileOf('The Weather Channel: Radar')),
    ).toBe('generic');
    expect(
      classOf(
        'weather channel radar',
        {},
        profileOf('The Weather Channel: Radar'),
      ),
    ).toBe('competitorBrand');
  });

  it('matches plural and inflected forms', () => {
    expect(classOf('forests')).toBe('ownBrand');
  });

  it('folds accents on both sides', () => {
    expect(classOf('café finder', {}, profileOf('Café Finder | Maps'))).toBe(
      'competitorBrand',
    );
  });

  it('finds a spaceless name inside a longer word', () => {
    expect(classOf('微信聊天', {}, profileOf('微信'))).toBe('competitorBrand');
    expect(classOf('聊天', {}, profileOf('微信'))).toBe('generic');
  });

  it('reads a keyword of stopwords or no text as generic', () => {
    expect(classOf('the app')).toBe('generic');
    expect(classOf('')).toBe('generic');
  });

  it('reads every keyword as generic without names or a flag', () => {
    const empty = brandProfileOf({
      title: null,
      developer: null,
      competitorTitles: [],
    });
    expect(classOf('forest', {}, empty)).toBe('generic');
  });
});

describe('brandProfileOf', () => {
  it('answers empty lists for missing titles and developers', () => {
    expect(
      brandProfileOf({
        title: null,
        developer: null,
        competitorTitles: [null, null],
      }),
    ).toEqual({
      own: [],
      competitors: [],
      categories: [],
      identity: { appIds: [], developerWords: [] },
    });
  });
});

describe('profileForListing', () => {
  it('drops the competitor names the own listing already uses and keeps the own names', () => {
    expect(
      profileForListing(forestProfile, {
        words: contentWords('a focus timer app'),
        titles: [],
      }),
    ).toEqual({
      own: forestProfile.own,
      competitors: [['todoist']],
      categories: [['focus', 'timer']],
      identity: { ...forestProfile.identity, listingWords: ['focus', 'timer'] },
    });
  });

  it('reads a full length description in well under a quarter of a second', () => {
    const description = Array.from(
      { length: 800 },
      (_, index) => `word${index % 97}`,
    );
    const started = performance.now();
    const profile = profileForListing(forestProfile, {
      words: description,
      titles: [],
    });
    expect(performance.now() - started).toBeLessThan(250);
    expect(profile.competitors).toEqual(forestProfile.competitors);
  });
});

describe('the market listing title', () => {
  const homeOnly = brandProfileOf({
    title: 'WeChat',
    developer: null,
    competitorTitles: [],
  });

  it('is an own name of the keywords of that market', () => {
    const market = profileForListing(homeOnly, { words: [], titles: ['微信'] });

    expect(
      classifyKeyword(
        { text: '微信', flags: BRAND, serpRelevance: 0.1 },
        market,
      ),
    ).toBe('ownBrand');
    expect(
      classifyKeyword(
        { text: 'wechat', flags: [], serpRelevance: null },
        market,
      ),
    ).toBe('ownBrand');
  });

  it('adds no name for a market without a listing', () => {
    expect(profileForListing(homeOnly, { words: [], titles: [] }).own).toEqual(
      homeOnly.own,
    );
  });
});

describe('category names across plurals', () => {
  it('keeps two spaceless names when one only contains the other', () => {
    const profile = brandProfileOf({
      title: null,
      developer: null,
      competitorTitles: ['微信: x', '微信支付: y'],
    });

    expect(
      classOf('微信支付', { listingWords: contentWords('微信') }, profile),
    ).toBe('competitorBrand');
  });

  it('drops a name two competitors share in singular and plural', () => {
    const profile = brandProfileOf({
      title: null,
      developer: null,
      competitorTitles: ['Focus Timer: x', 'Focus Timers: y'],
    });

    expect(classOf('focus timer', {}, profile)).toBe('generic');
  });
});

describe('a keyword of stopwords only', () => {
  it('reads the brand flag', () => {
    expect(classOf('the app', { flags: BRAND, serpRelevance: 0.1 })).toBe(
      'competitorBrand',
    );
  });

  it('stays generic without the flag', () => {
    expect(classOf('the app', { serpRelevance: 0.1 })).toBe('generic');
  });
});

describe('competitor brands read from the search leaders', () => {
  const leader = (
    title: string,
    developer: string | null = null,
    storeAppId: string | null = null,
  ): SerpLeader => ({ title, developer, storeAppId });
  const profileOf = (
    title: string,
    developer: string,
    storeAppId: string,
    competitorTitles: string[] = [],
  ) => brandProfileOf({ title, developer, storeAppId, competitorTitles });
  const wordscapes = profileOf(
    'Wordscapes: Word puzzle game',
    'PeopleFun',
    'com.peoplefun.wordcross',
  );
  const bbva = profileOf('BBVA México', 'BBVA Bancomer, S.A.', '374824226');
  const ausweis = profileOf(
    'AusweisApp Bund',
    'Governikus Service GmbH',
    '948660805',
  );
  const eDevlet = profileOf('e-Devlet', 'T.C. Cumhurbaşkanlığı', '976505454');
  const BANCO = 'Banco Santander Mexico SA - Mexico';
  const SANTANDER = [
    leader('App Santander', BANCO, '498944221'),
    leader('Santander Nómina', BANCO, '1447292951'),
    leader('Nu: Haz más con tu dinero', 'NU PAGAMENTOS', '814456780'),
  ];
  const ZYNGA = [
    leader('Classic Words With Friends', 'Zynga'),
    leader('Words With Friends Word Game', 'Zynga'),
    leader('Snap Assist for WWF', 'Firecracker Software LLC'),
  ];
  const SCRABBLE = [
    leader('Scrabble® GO – Fun with Words!', 'Scopely'),
    leader('Classic Words Solo', 'Lulo Apps'),
    leader('Easy Words - Word Puzzle Games', 'Easybrain'),
  ];
  const ELSTER = [
    leader('MeinELSTER+', 'Bayerisches Landesamt fuer Steuern'),
    leader('ElsterSecure', 'Bayerisches Landesamt fuer Steuern'),
    leader('Elster & Steuererklärung Tax', 'Sanzhar Baibolotov'),
  ];
  const TURKIYE = [
    leader('e-Devlet', 'T.C. Cumhurbaşkanlığı', '976505454'),
    leader(
      'Türkiye Sigorta Mobil',
      'Turkiye Hayat ve Emeklilik Anonim Sirketi',
    ),
    leader('Türkiye Yaşam Simülasyonu', 'MUSTAFA YOKUS'),
  ];

  it.each([
    ['words with friends', 0.38, ZYNGA, wordscapes],
    ['scrabble', 0.1, SCRABBLE, wordscapes],
    ['santander', 0.3, SANTANDER, bbva],
    ['elster', 0.1, ELSTER, ausweis],
  ])(
    'reads %s as a competitor brand',
    (text, serpRelevance, leaders, profile) => {
      expect(
        classOf(text, { serpRelevance, leaders, listingWords: [] }, profile),
      ).toBe('competitorBrand');
    },
  );

  it('reads a word two developers lead with as generic', () => {
    expect(
      classOf(
        'türkiye',
        { serpRelevance: 0.2, leaders: TURKIYE, listingWords: [] },
        eDevlet,
      ),
    ).toBe('generic');
  });

  it('keeps a name one developer holds a brand however relevant the search reads', () => {
    expect(
      classOf(
        'elster',
        { serpRelevance: 0.9, leaders: ELSTER, listingWords: [] },
        ausweis,
      ),
    ).toBe('competitorBrand');
  });

  it('keeps an exact name one other developer imitates a brand however relevant', () => {
    const kuaishou = [
      leader('快手', 'Beijing Kwai Technology Co., Ltd.'),
      leader('快手极速版', '华艺汇龙'),
      leader('抖音', 'Beijing Douyin Technology Co., Ltd.'),
    ];
    const profile = profileOf('QQ', 'Tencent', '444934666');
    expect(
      classOf(
        '快手',
        { serpRelevance: 0.6, leaders: kuaishou, listingWords: [] },
        profile,
      ),
    ).toBe('competitorBrand');
  });

  it('lets the relevance overrule a name several developers share as a family', () => {
    const family = [
      leader('App Santander', 'Banco Santander Mexico SA'),
      leader('Santander España', 'Banco Santander'),
      leader('Santander Consumer', 'Santander Consumer USA Inc.'),
    ];
    expect(
      classOf(
        'santander',
        { serpRelevance: 0.2, leaders: family, listingWords: [] },
        ausweis,
      ),
    ).toBe('competitorBrand');
    expect(
      classOf(
        'santander',
        { serpRelevance: 0.9, leaders: family, listingWords: [] },
        ausweis,
      ),
    ).toBe('generic');
  });

  it("classes a sister app's name as an own brand", () => {
    const vipps = profileOf('Vipps', 'Vipps MobilePay AS', '984380185');
    const leaders = [
      leader('MobilePay', 'Vipps MobilePay AS'),
      leader('Get paid - by Vipps MobilePay', 'Vipps MobilePay AS'),
      leader('Vipps', 'Vipps MobilePay AS', '984380185'),
      leader('Mobily Pay', 'Etihad Digital Financial Company'),
    ];
    expect(
      classOf(
        'mobilepay',
        { serpRelevance: 0.2, leaders, listingWords: [] },
        vipps,
      ),
    ).toBe('ownBrand');
    expect(
      classOf(
        'mobilepay',
        { serpRelevance: 0.6, leaders, listingWords: [] },
        vipps,
      ),
    ).toBe('generic');
    expect(
      classOf(
        'vipps',
        { serpRelevance: 0.2, leaders, listingWords: [] },
        vipps,
      ),
    ).toBe('ownBrand');
  });

  it('reads the own name before the leaders', () => {
    const santander = profileOf('Santander', BANCO, '498944221');
    expect(
      classOf(
        'santander',
        { serpRelevance: 0.3, leaders: SANTANDER, listingWords: [] },
        santander,
      ),
    ).toBe('ownBrand');
  });

  it('reads a category name before the leaders', () => {
    const shared = brandProfileOf({
      title: null,
      developer: null,
      competitorTitles: ['Focus Timer: x', 'Focus Timer: y'],
    });
    expect(
      classOf(
        'focus timer',
        {
          serpRelevance: 0.1,
          leaders: [leader('Focus Timer Pro', 'Studio A')],
          listingWords: [],
        },
        shared,
      ),
    ).toBe('generic');
  });

  it('answers as before without leaders', () => {
    expect(classOf('focus timer', { listingWords: [] }, eDevlet)).toBe(
      'generic',
    );
    expect(
      classOf('focus timer', { leaders: [], listingWords: [] }, eDevlet),
    ).toBe('generic');
  });

  it('reads a word the own title carries as no rival brand', () => {
    const focusFlow = profileOf('Focus Flow Timer', 'Own Studio', 'own');
    expect(
      classOf(
        'focus flow',
        {
          serpRelevance: 0.2,
          leaders: [
            leader('Focus Flow: Study Timer', 'Rival Studio'),
            leader('Deep Work', 'Studio B'),
            leader('Pomodoro', 'Studio C'),
            leader('Focus Flow Timer', 'Own Studio', 'own'),
          ],
          listingWords: [],
        },
        focusFlow,
      ),
    ).toBe('generic');
  });

  it('keeps a flagged search a competitor brand when no leaders are stored', () => {
    expect(
      classOf(
        'spotify',
        { flags: BRAND, serpRelevance: 0.1, listingWords: [] },
        eDevlet,
      ),
    ).toBe('competitorBrand');
  });

  it('keeps the brand flag as the last word', () => {
    expect(
      classOf(
        'spotify',
        {
          flags: BRAND,
          serpRelevance: 0.1,
          leaders: [
            leader('Spotify: Music', 'Spotify AB'),
            leader('Spotify Tracker', 'Dev X'),
          ],
          listingWords: [],
        },
        eDevlet,
      ),
    ).toBe('competitorBrand');
  });

  it('keeps the known misses generic', () => {
    expect(
      classOf(
        'mhrs',
        {
          serpRelevance: 0.1,
          leaders: [leader('CDAS'), leader('e-Nabız'), leader('Instagram')],
          listingWords: [],
        },
        eDevlet,
      ),
    ).toBe('generic');
    expect(
      classOf(
        'ptt',
        {
          serpRelevance: 0.4,
          leaders: [
            leader('Mo PTT', 'Dev A'),
            leader('nPTT - 沒帳號也可以當鄉民', 'Dev B'),
            leader('JPTT', 'Dev C'),
          ],
          listingWords: [],
        },
        eDevlet,
      ),
    ).toBe('generic');
  });
});

describe('a company named after a word of the own listing', () => {
  const leader = (title: string, developer: string): SerpLeader => ({
    title,
    developer,
    storeAppId: title,
  });
  const leaders = [
    leader('Budget: Money Planner', 'Budget, Inc.'),
    leader('Monthly Budget', 'Studio A'),
    leader('Family Budget', 'Studio B'),
    leader('Expense Log', 'Studio C'),
  ];
  const classed = (title: string) => {
    const profile = brandProfileOf({
      title,
      developer: 'Own Studio',
      competitorTitles: [],
    });
    const budget = {
      text: 'budget',
      flags: [],
      serpRelevance: 0.3,
      leaders,
    };
    const keywords = [budget, { ...budget, text: 'budget app', leaders: [] }];
    return withTrackedRivalNames(
      keywords.map((keyword) => ({
        text: keyword.text,
        country: 'us',
        keywordClass: classifyKeyword(
          keyword,
          profileForListing(profile, {
            words: contentWords(title),
            titles: [title],
          }),
        ),
        keywordClassSource: 'detected' as const,
      })),
    ).map((keyword) => keyword.keywordClass);
  };

  it('keeps the word and every phrase around it generic', () => {
    expect(classed('Budget Planner: Expense Tracker')).toEqual([
      'generic',
      'generic',
    ]);
  });

  it('reads the company as a brand beside a listing without the word', () => {
    expect(classed('Expense Tracker: Money')).toEqual([
      'competitorBrand',
      'competitorBrand',
    ]);
  });
});

describe('joined and spaced names', () => {
  const ownProfile = (title: string | null, storeAppId: string | null = null) =>
    brandProfileOf({
      title,
      developer: null,
      storeAppId,
      competitorTitles: [],
    });
  const rivalProfile = (...competitorTitles: string[]) =>
    brandProfileOf({ title: null, developer: null, competitorTitles });
  const eDevlet = brandProfileOf({
    title: 'e-Devlet',
    developer: 'T.C. CUMHURBAŞKANLIĞI SİBER GÜVENLİK BAŞKANLIĞI',
    competitorTitles: [],
  });
  const LEBONCOIN = [
    { title: 'leboncoin', developer: 'LBC France', storeAppId: '484115113' },
  ];

  it.each(['edevlet', 'e devlet', 'edevlet giris'])(
    'reads %s as the own name e-Devlet',
    (text) => {
      expect(classOf(text, { listingWords: [] }, eDevlet)).toBe('ownBrand');
    },
  );

  it('keeps a single word of the name generic', () => {
    expect(classOf('devlet', { listingWords: [] }, eDevlet)).toBe('generic');
  });

  it.each(['le bon coin', 'le bon coin annonces'])(
    'reads %s as the own name leboncoin',
    (text) => {
      expect(classOf(text, { listingWords: [] }, ownProfile('leboncoin'))).toBe(
        'ownBrand',
      );
    },
  );

  it('reads a flagged search the own app leads as the own brand', () => {
    const flagged = {
      flags: BRAND,
      serpRelevance: 0.1,
      leaders: LEBONCOIN,
      listingWords: [],
    };
    expect(classOf('le bon coin', flagged, ownProfile(null, '484115113'))).toBe(
      'ownBrand',
    );
    expect(classOf('le bon coin', flagged, ownProfile(null, '999'))).toBe(
      'competitorBrand',
    );
  });

  it('reads a joined keyword as a spaced own name', () => {
    expect(
      classOf(
        'leboncoin',
        { listingWords: [] },
        ownProfile('Le Bon Coin: Annonces'),
      ),
    ).toBe('ownBrand');
  });

  it('reads joined and spaced competitor names', () => {
    expect(
      classOf('geo guessr', { listingWords: [] }, rivalProfile('GeoGuessr')),
    ).toBe('competitorBrand');
    expect(classOf('wifi', { listingWords: [] }, rivalProfile('Wi-Fi'))).toBe(
      'competitorBrand',
    );
  });

  it('reads a joined category name as generic', () => {
    expect(
      classOf(
        'focustimer',
        { listingWords: [] },
        rivalProfile('Focus Timer: x', 'Focus Timer - y'),
      ),
    ).toBe('generic');
  });

  it('joins a name of four letters or more only', () => {
    expect(classOf('wifi', { listingWords: [] }, ownProfile('Wi-Fi'))).toBe(
      'ownBrand',
    );
    expect(classOf('abc', { listingWords: [] }, ownProfile('A-Bc'))).toBe(
      'generic',
    );
  });
});

describe('developer names with a dotted legal suffix', () => {
  const ioProfile = brandProfileOf({
    title: 'IO',
    developer: 'PagoPA S.p.A.',
    storeAppId: 'it.pagopa.io.app',
    competitorTitles: [],
  });
  const leader = (title: string, developer: string): SerpLeader => ({
    title,
    developer,
    storeAppId: null,
  });

  it('reads the developer name of the app as its own brand', () => {
    expect(classOf('pagopa', { listingWords: [] }, ioProfile)).toBe('ownBrand');
  });

  it('reads a rival developer name of several words as a competitor brand', () => {
    const leaders = [
      leader('BancoPosta', 'Poste Italiane S.p.A.'),
      leader('Satispay', 'Satispay Europe S.A.'),
      leader('Weather', 'Meteo S.r.l.'),
    ];
    expect(
      classOf(
        'poste italiane',
        { serpRelevance: 0.1, leaders, listingWords: [] },
        ioProfile,
      ),
    ).toBe('competitorBrand');
  });
});

describe('withTrackedRivalNames', () => {
  const detected = (
    text: string,
    keywordClass: KeywordClass,
    country = 'kz',
  ) => ({
    text,
    country,
    keywordClass,
    keywordClassSource: 'detected' as const,
  });
  const owned = (text: string, keywordClass: KeywordClass) => ({
    ...detected(text, keywordClass),
    keywordClassSource: 'owner' as const,
  });
  const classesOf = (items: Parameters<typeof withTrackedRivalNames>[0]) =>
    withTrackedRivalNames(items).map((item) => [
      item.text,
      item.keywordClass,
      item.keywordClassSource,
    ]);

  it('reads a phrase holding a tracked competitor brand as one', () => {
    expect(
      classesOf([
        detected('halyk', 'competitorBrand'),
        detected('halyk переводы', 'generic'),
        detected('переводы', 'generic'),
      ]),
    ).toEqual([
      ['halyk', 'competitorBrand', 'detected'],
      ['halyk переводы', 'competitorBrand', 'detected'],
      ['переводы', 'generic', 'detected'],
    ]);
  });

  it('stops asking about a name once the owner calls it a rival', () => {
    const asked = { ...detected('obsidian', 'generic'), possibleBrand: true };
    const promoted = withTrackedRivalNames([
      owned('obsidián', 'competitorBrand'),
      asked,
    ])[1];

    expect(promoted.keywordClass).toBe('competitorBrand');
    expect(promoted.possibleBrand).toBeUndefined();
    expect(withTrackedRivalNames([asked])).toEqual([asked]);
  });

  it('reads a brand written joined or apart', () => {
    expect(
      classesOf([
        detected('home bank', 'competitorBrand'),
        detected('homebank kz', 'generic'),
      ]),
    ).toEqual([
      ['home bank', 'competitorBrand', 'detected'],
      ['homebank kz', 'competitorBrand', 'detected'],
    ]);
  });

  it("follows the owner's class of the shorter keyword", () => {
    expect(
      classesOf([
        owned('halyk', 'competitorBrand'),
        detected('halyk переводы', 'generic'),
        owned('kaspi', 'generic'),
        detected('kaspi переводы', 'generic'),
      ]),
    ).toEqual([
      ['halyk', 'competitorBrand', 'owner'],
      ['halyk переводы', 'competitorBrand', 'detected'],
      ['kaspi', 'generic', 'owner'],
      ['kaspi переводы', 'generic', 'detected'],
    ]);
  });

  it("keeps the owner's class and an own brand of the longer keyword", () => {
    expect(
      classesOf([
        detected('halyk', 'competitorBrand'),
        owned('halyk переводы', 'generic'),
        detected('kaspi halyk', 'ownBrand'),
      ]),
    ).toEqual([
      ['halyk', 'competitorBrand', 'detected'],
      ['halyk переводы', 'generic', 'owner'],
      ['kaspi halyk', 'ownBrand', 'detected'],
    ]);
  });

  it('keeps every word of the tracked competitor brand', () => {
    expect(
      classesOf([
        owned('my bank', 'competitorBrand'),
        detected('bank loans', 'generic'),
        detected('my bank loans', 'generic'),
      ]),
    ).toEqual([
      ['my bank', 'competitorBrand', 'owner'],
      ['bank loans', 'generic', 'detected'],
      ['my bank loans', 'competitorBrand', 'detected'],
    ]);
  });

  it('follows an owner brand made of function words but not a detected one', () => {
    expect(
      classesOf([
        owned('about you', 'competitorBrand'),
        detected('about you fashion', 'generic'),
        detected('the app', 'competitorBrand'),
        detected('the app store', 'generic'),
      ]),
    ).toEqual([
      ['about you', 'competitorBrand', 'owner'],
      ['about you fashion', 'competitorBrand', 'detected'],
      ['the app', 'competitorBrand', 'detected'],
      ['the app store', 'generic', 'detected'],
    ]);
  });

  it('reads a competitor brand of another market apart', () => {
    expect(
      classesOf([
        detected('halyk', 'competitorBrand', 'ru'),
        detected('halyk переводы', 'generic'),
      ]),
    ).toEqual([
      ['halyk', 'competitorBrand', 'detected'],
      ['halyk переводы', 'generic', 'detected'],
    ]);
  });

  it('leaves keywords without a class alone', () => {
    const items = [{ text: 'halyk', country: 'kz' }];
    expect(withTrackedRivalNames(items)).toEqual(items);
  });
});
