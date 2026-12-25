import { SerpLeader } from '../scoring/score-signals';
import { OwnIdentity } from './leader-words';
import { asksOtherApp } from './possible-brand';

const leader = (
  title: string,
  developer: string | null = null,
  storeAppId: string | null = null,
): SerpLeader => ({ title, developer, storeAppId });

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
