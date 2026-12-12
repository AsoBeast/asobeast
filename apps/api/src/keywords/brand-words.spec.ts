import {
  BRAND_NAME_MAX_WORDS,
  brandNameOf,
  contentWords,
  developerNameOf,
  developerWordsOf,
  holdsJoined,
  JOINED_NAME_MIN_CHARS,
  leaderBrandWordsOf,
  spellsJoined,
} from './brand-words';

const words = (name: readonly string[] | null) =>
  name === null ? null : [...name];

describe('brandNameOf', () => {
  it.each([
    ['Forest: Stay Focused', ['forest']],
    ['Todoist - To-Do List & Calendar', ['todoist']],
    ['Notion', ['notion']],
    ['GeoGuessr', ['geoguessr']],
    ['Habit Tracker', null],
    ['Habit Tracker.', null],
    ['Café Finder | Maps', ['cafe', 'finder']],
    ['Things 3: Task Manager', ['things', '3']],
    ['The Weather Channel: Radar', ['weather', 'channel']],
    ['Plan Your Day Better Today: Planner', null],
    ['Plan Your Day: Planner', ['plan', 'day']],
    ['Yahoo! Mail', null],
    ['Go! Go! Kitty!', null],
    ['¡Hola! - Spanish', ['hola']],
    ['¿Quién?: Trivia', ['quien']],
    ['Bank Hapoalim · Pay', ['bank', 'hapoalim']],
    ['Wi-Fi Finder', null],
    ['e-Devlet', ['e', 'devlet']],
    ['Wi-Fi', ['wi', 'fi']],
    ['leboncoin', ['leboncoin']],
    ['Notion ®', ['notion']],
    ['Bla Bla Car: Rides', ['bla', 'bla', 'car']],
    ['Alpha-Beta-Gamma-Delta', null],
    ['微信', ['微信']],
    ['', null],
    ['The', null],
    [': x', null],
  ])('reads %j as %j', (title, expected) => {
    expect(words(brandNameOf(title))).toEqual(expected);
  });

  it(`accepts a lead of ${BRAND_NAME_MAX_WORDS} words and refuses one more`, () => {
    expect(words(brandNameOf('Alpha Beta Gamma: x'))).toEqual([
      'alpha',
      'beta',
      'gamma',
    ]);
    expect(brandNameOf('Alpha Beta Gamma Delta: x')).toBeNull();
  });
});

describe('developerNameOf', () => {
  it.each([
    ['Seekrtech Inc.', ['seekrtech']],
    ['Notion Labs, Inc.', ['notion']],
    ['Apps Inc', null],
    ['John Smith', ['john', 'smith']],
    ['PagoPA S.p.A.', ['pagopa']],
    ['Poste Italiane S.p.A.', ['poste', 'italiane']],
    ['Square Enix K.K.', ['square', 'enix']],
    [null, null],
  ])('reads %j as %j', (developer, expected) => {
    expect(words(developerNameOf(developer))).toEqual(expected);
  });
});

describe('contentWords', () => {
  it('drops stopwords and folds accents', () => {
    expect(contentWords('The best café app')).toEqual(['cafe']);
  });

  it('answers nothing for empty text', () => {
    expect(contentWords('')).toEqual([]);
  });
});

describe('leaderBrandWordsOf', () => {
  it.each([
    ['Scrabble® GO – Fun with Words!', ['scrabble', 'go']],
    ['Classic Words With Friends', ['classic', 'words', 'friends']],
    ['Words With Friends Word Game', ['words', 'friends', 'word', 'game']],
    ['Elster & Steuererklärung Tax', ['elster']],
    ['MeinELSTER+', ['meinelster']],
    ['App Santander', ['santander']],
    ['Santander Nómina', ['santander', 'nomina']],
    ['Türkiye Sigorta Mobil', ['turkiye', 'sigorta', 'mobil']],
    ['Yahoo! Mail', ['yahoo', 'mail']],
    ['', []],
  ])('reads %j as %j', (title, expected) => {
    expect(leaderBrandWordsOf(title)).toEqual(expected);
  });
});

describe('developerWordsOf', () => {
  it.each([
    [
      'Banco Santander Mexico SA - Mexico',
      ['banco', 'santander', 'mexico', 'mexico'],
    ],
    ['Zynga', ['zynga']],
    ['Notion Labs, Inc.', ['notion']],
    ['Telefónica S.A.', ['telefonica']],
    ['Banque Misr S.A.E', ['banque', 'misr']],
    ['Example S.r.l.', ['example']],
    ['Booking.com B.V.', ['booking', 'com']],
    ['Enel SpA', ['enel']],
    ['PagoPA S.p.A', ['pagopa']],
    ['J.P. Morgan', ['jp', 'morgan']],
    [null, []],
  ])('reads %j as %j', (developer, expected) => {
    expect(developerWordsOf(developer)).toEqual(expected);
  });
});

describe('spellsJoined', () => {
  it('reads a name of at least four letters', () => {
    expect(JOINED_NAME_MIN_CHARS).toBe(4);
  });

  it.each([
    [['edevlet'], ['e', 'devlet'], true],
    [['e', 'devlet'], ['edevlet'], true],
    [['le', 'bon', 'coin'], ['leboncoin'], true],
    [['wi', 'fi'], ['wifi'], true],
    [['forest'], ['forest'], false],
    [['u', 's'], ['us'], false],
    [['a', 'bc'], ['abc'], false],
    [['edevlet'], ['e', 'devlet', 'x'], false],
    [[], [], false],
  ])('reads %j against %j as %s', (words, name, expected) => {
    expect(spellsJoined(words, name)).toBe(expected);
  });
});

describe('holdsJoined', () => {
  it.each([
    [['edevlet', 'giris'], ['e', 'devlet'], true],
    [['annonces', 'le', 'bon', 'coin'], ['leboncoin'], true],
    [['wday', 'stormtracker'], ['storm', 'tracker'], true],
    [['storm', 'tracker'], ['storm', 'tracker'], true],
    [['forest', 'timer'], ['forest'], false],
    [['u', 's'], ['us'], false],
    [['le', 'bonus', 'coin'], ['leboncoin'], false],
    [[], ['leboncoin'], false],
  ])('%j holds %j joined or apart: %s', (haystack, name, expected) => {
    expect(holdsJoined(haystack, name)).toBe(expected);
  });
});
