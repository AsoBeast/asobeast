import { SerpLeader } from '../scoring/score-signals';
import { OwnIdentity } from './leader-words';
import { asksOtherApp } from './possible-brand';

const leader = (
  title: string,
  developer: string | null = null,
  storeAppId: string | null = null,
  website?: string,
): SerpLeader => ({ title, developer, storeAppId, website });

const sited = (title: string, developer: string, website: string) =>
  leader(title, developer, null, website);

const OWN: OwnIdentity = { appIds: [], developerWords: [] };

const FILLER = [
  leader('Budget Planner', 'Studio A'),
  leader('Money Manager', 'Studio B'),
  leader('Expense Tracker', 'Studio C'),
];

const asks = (
  text: string,
  leaders: readonly SerpLeader[],
  own: OwnIdentity = OWN,
) => asksOtherApp(text.split(' '), leaders, own, 'generic');

describe('asksOtherApp', () => {
  it('still questions one word that is the whole name of a leader', () => {
    expect(asks('obsidian', [leader('Obsidian', 'Dynalist')])).toBe(true);
  });

  it('never questions a competitor brand, which is settled', () => {
    expect(
      asksOtherApp(
        ['obsidian'],
        [leader('Obsidian', 'Dynalist')],
        OWN,
        'competitorBrand',
      ),
    ).toBe(false);
  });

  describe('a longer keyword that holds the name of a leader', () => {
    const PLAY = leader('WhatsApp Messenger', 'WhatsApp LLC', 'com.whatsapp');
    const IOS = leader('WhatsApp Messenger', 'WhatsApp Inc.', '310633997');

    it.each([
      ['Google Play', PLAY],
      ['the App Store', IOS],
    ])('questions "whatsapp alternative" on %s', (_, whatsapp) => {
      expect(asks('whatsapp alternative', [whatsapp, ...FILLER])).toBe(true);
    });

    it('accepts one imitator that writes the name', () => {
      expect(
        asks('whatsapp alternative', [
          PLAY,
          leader('Stickers for WhatsApp', 'Studio F'),
        ]),
      ).toBe(true);
      expect(
        asks('whatsapp alternative', [
          PLAY,
          leader('Stickers for WhatsApp', 'Studio F'),
          leader('Status Saver WhatsApp', 'Studio G'),
        ]),
      ).toBe(false);
    });

    it('never counts the own apps as imitators', () => {
      const leaders = [
        PLAY,
        leader('Stickers for WhatsApp', 'Studio F'),
        leader('Status Saver WhatsApp', 'Studio G', 'com.studio.saver'),
      ];

      expect(asks('whatsapp alternative', leaders)).toBe(false);
      expect(
        asks('whatsapp alternative', leaders, {
          ...OWN,
          appIds: ['com.studio.saver'],
        }),
      ).toBe(true);
    });

    it('leaves a subject word that opens a package alone', () => {
      expect(
        asks('sudoku offline', [
          leader('Sudoku Classic', 'Studio D', 'com.sudoku.classic'),
          leader('Sudoku Daily', 'Studio E'),
          leader('Killer Sudoku', 'Studio F'),
        ]),
      ).toBe(false);
    });

    it('needs the title to open with the word of the package', () => {
      expect(
        asks('educational game', [
          leader('Baby Fun', 'Studio D', 'com.educational.baby'),
        ]),
      ).toBe(false);
    });

    it('leaves a word the own listing shows alone', () => {
      expect(
        asks('whatsapp stickers', [PLAY], {
          ...OWN,
          listingWords: ['stickers', 'for', 'whatsapp'],
        }),
      ).toBe(false);
    });

    it('never questions the own app and reads three leaders only', () => {
      expect(
        asks('whatsapp alternative', [PLAY], {
          appIds: ['com.whatsapp'],
          developerWords: [],
        }),
      ).toBe(false);
      expect(asks('whatsapp alternative', [...FILLER, PLAY])).toBe(false);
    });
  });

  describe('a name only the website of an App Store leader shows', () => {
    const YOUVERSION = [
      sited('Bible', 'Life.Church', 'http://www.youversion.com/about'),
      leader('Holy Bible You Version', 'Top Cool Apps LLC'),
      leader('Bible for Women & Daily Study', 'Nataliia Shukalovich'),
      leader('King James Bible - Verse+Audio', 'Ozion'),
    ];
    const SPANISHDICT = [
      sited(
        'SpanishDictionary.com Learning',
        'Curiosity Media',
        'http://www.spanishdict.com/',
      ),
      leader('ConjuGato: Learn Spanish Verbs', 'Ivan Miroshnichenko'),
      leader('Spanish Dictionary - Dict Box', 'Xung Le'),
      leader('English Spanish Dict', 'Phan Phuoc Luong'),
    ];

    it('questions "youversion", whose app is titled Bible', () => {
      expect(asks('youversion', YOUVERSION)).toBe(true);
    });

    it('questions "spanishdict" beside one app that writes the words', () => {
      expect(asks('spanishdict', SPANISHDICT)).toBe(true);
    });

    it('questions a longer keyword that holds the name', () => {
      expect(asks('youversion bible', YOUVERSION)).toBe(true);
    });

    it.each([
      ['https://www.acmenotes.co.uk/help', true],
      ['https://acme-notes.com', true],
      ['https://support.acmenotes.com', true],
      ['HTTPS://WWW.AcmeNotes.com', true],
      ['www.acmenotes.com', true],
      ['https://acmenotes.ne.jp', true],
      ['https://acmenotes.web.app', true],
      ['https://acmenotes.pages.dev', true],
      ['https://acmenotes.info.pl', true],
      ['https://acmenotes.asso.fr', true],
      ['https://acmenotes.info', true],
      ['https://user:pw@acmenotes.info', true],
      ['https://acmenotes.info.', true],
      ['https://acmenotes.github.io', false],
      ['https://acmenotes.studio.com', false],
      ['https://sites.google.com/view/acmenotes', false],
      ['acmenotes', false],
      ['', false],
    ])('reads the name in %s: %s', (website, asked) => {
      expect(asks('acmenotes', [sited('Notes', 'Studio D', website)])).toBe(
        asked,
      );
    });

    it('never asks about a name shorter than four letters', () => {
      const SITE = sited('Notes', 'Studio D', 'https://sap.com');

      expect(asks('sap', [SITE])).toBe(false);
    });

    it.each([
      ['support', 'https://support.sap.com'],
      ['info', 'https://acmenotes.info.pl'],
      ['info', 'https://www.info.pl'],
      ['help', 'https://help.sap.co.uk'],
      ['support', 'https://support.info.com'],
      ['pages', 'https://acmenotes.pages.dev'],
      ['pages', 'https://pages.dev'],
    ])('never takes %s of %s for the name', (word, website) => {
      expect(asks(word, [sited('Notes', 'Studio D', website)])).toBe(false);
    });

    it.each([
      ['书旗小说', 'https://书旗小说.cn'],
      ['书旗小说', 'xn--1jqw64avshex3b.cn'],
      ['fußball', 'https://www.fußball.de'],
    ])('reads the name %s in %s', (word, website) => {
      expect(asks(word, [sited('Notes', 'Studio D', website)])).toBe(true);
    });

    it('leaves a word two other publishers use alone', () => {
      const WEATHER = sited(
        'The Channel - Radar',
        'Studio D',
        'https://www.weather.com',
      );
      const others = [
        leader('Storm Weather', 'Studio E'),
        leader('Rain Weather', 'Studio F'),
      ];

      expect(asks('weather', [WEATHER, others[0]])).toBe(true);
      expect(asks('weather', [WEATHER, ...others])).toBe(false);
      expect(asks('weather radar', [WEATHER, ...others])).toBe(false);
    });

    it('never counts the own app beside the site', () => {
      const leaders = [
        sited('Notes', 'Studio D', 'https://acmenotes.com'),
        leader('Export for Acmenotes', 'Studio E'),
        leader('Backup for Acmenotes', 'Studio F', 'own-app'),
      ];
      const own = { ...OWN, appIds: ['own-app'] };

      expect(asks('acmenotes', leaders)).toBe(false);
      expect(asks('acmenotes', leaders, own)).toBe(true);
    });

    it('leaves an ordinary phrase that is also a domain alone', () => {
      expect(
        asks('recipe calculator', [
          sited('Cook & Bake', 'Studio D', 'https://recipecalculator.com'),
        ]),
      ).toBe(false);
    });

    it('leaves the own site and a word the own listing shows alone', () => {
      expect(
        asks('youversion', YOUVERSION, {
          appIds: [],
          developerWords: ['life', 'church'],
        }),
      ).toBe(false);
      expect(
        asks('youversion', YOUVERSION, {
          ...OWN,
          listingWords: ['youversion', 'bible'],
        }),
      ).toBe(false);
    });

    it('reads the first three results only', () => {
      expect(asks('youversion', [...FILLER, YOUVERSION[0]])).toBe(false);
    });
  });

  describe('a phrase that is the whole name of a leader', () => {
    const BINGO = leader(
      'Bingo Cash',
      'Papaya Gaming',
      'com.papaya.bingocash.play',
    );

    it('questions a name its package spells too', () => {
      expect(
        asks('bingo cash', [
          BINGO,
          leader('Bingo Tour: Win Real Cash', 'Aviagames'),
          leader('Bingo Real Money: Win Cash', 'PAmos'),
          leader('Cash Bingo Party', 'Studio D'),
        ]),
      ).toBe(true);
    });

    it('still asks when the listing only uses the words apart', () => {
      const asksWith = (listingWords: string[]) =>
        asksOtherApp(
          ['bingo', 'cash'],
          [BINGO],
          { ...OWN, listingWords },
          'generic',
        );

      expect(asksWith(['bingo', 'win', 'cash'])).toBe(true);
      expect(asksWith(['play', 'bingo', 'cash'])).toBe(false);
    });

    it('leaves an exact title alone when the package says something else', () => {
      expect(
        asks('photo eraser', [
          leader('Photo Eraser', 'Studio D', 'com.studio.retouch'),
        ]),
      ).toBe(false);
    });

    it('questions a title that opens with its publisher', () => {
      const leaders = [
        leader('Google Docs', 'Google', '842842640'),
        leader('Templates for Google Docs', 'Studio D'),
        leader('Backup for Google Drive', 'Studio E'),
      ];
      const imitator = leader('Google Docs AI', 'Studio F');

      expect(asks('google docs', leaders)).toBe(true);
      expect(asks('google docs', [...leaders, imitator])).toBe(false);
    });

    it.each(['Segvburg ltd', 'Elite Senior Dating', ''])(
      'leaves an exact title by "%s" alone when its app id is a number',
      (developer) => {
        const DATING = leader('Senior Dating', developer, '1234567890');

        expect(asks('senior dating', [DATING])).toBe(false);
      },
    );

    it('leaves a phrase two other publishers use alone', () => {
      expect(
        asks('bus times', [
          leader('Bus Times', 'Studio D', 'com.studio.bustimes'),
          leader('Bus Times London', 'Studio E'),
          leader('City Bus Times', 'Studio F'),
        ]),
      ).toBe(false);
    });
  });

  describe('a keyword that adds words to the own name', () => {
    const own: OwnIdentity = { ...OWN, listingWords: ['chess', 'board'] };
    const CHESS_COM = leader('Chess - Play & Learn', 'Chess.com', 'com.chess');
    const asksOwn = (text: string, leaders: readonly SerpLeader[]) =>
      asksOtherApp(text.split(' '), leaders, own, 'ownBrand');

    it('questions the name of another developer', () => {
      expect(asksOwn('chess com', [CHESS_COM, ...FILLER])).toBe(true);
    });

    it('still asks when the words only appear apart in the listing', () => {
      const asksWith = (listingWords: string[]) =>
        asksOtherApp(
          ['chess', 'com'],
          [CHESS_COM, ...FILLER],
          { ...own, listingWords },
          'ownBrand',
        );

      expect(asksWith(['chess', 'support', 'example', 'com'])).toBe(true);
      expect(asksWith(['com', 'chess'])).toBe(true);
      expect(asksWith(['visit', 'chess', 'com'])).toBe(false);
    });

    it('leaves a name two other publishers use alone', () => {
      const rivals = ['A', 'B'].map((name) =>
        leader(`Chess Com ${name}`, `Studio ${name}`),
      );

      expect(asksOwn('chess com', [CHESS_COM, ...rivals.slice(1)])).toBe(true);
      expect(asksOwn('chess com', [CHESS_COM, ...rivals])).toBe(false);
    });

    it('leaves an ordinary phrase and the bare own name alone', () => {
      expect(asksOwn('chess puzzles', [CHESS_COM, ...FILLER])).toBe(false);
      expect(asksOwn('chess', [CHESS_COM, ...FILLER])).toBe(false);
      expect(
        asksOwn('chess no ads', [leader('Chess No Ads', 'Studio D')]),
      ).toBe(false);
    });
  });
});
