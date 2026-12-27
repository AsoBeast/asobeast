import {
  AppStoreLocalization,
  KeywordCoverageRow,
  KeywordFieldSuggestion,
  keywordFieldChars,
  packKeywordField,
  tokenize,
  TrackedKeywordItem,
} from '@asobeast/shared';
import {
  suggestKeywordField,
  SuggestionListing,
} from './keyword-field-suggestion';
import { listingFieldTexts } from './listing-field-audits';

const item = (
  keywordId: string,
  text: string,
  volume: number,
  keywordClass?: TrackedKeywordItem['keywordClass'],
): TrackedKeywordItem =>
  ({
    keywordId,
    text,
    volume,
    relevance: 100,
    keywordClass,
  }) as TrackedKeywordItem;

const row = (keywordId: string, uncovered: boolean): KeywordCoverageRow =>
  ({ keywordId, uncovered }) as KeywordCoverageRow;

const listing = ({
  title = '',
  subtitle = '',
  keywordField = '',
  appName = title,
}: {
  title?: string;
  subtitle?: string;
  keywordField?: string;
  appName?: string;
} = {}): SuggestionListing => ({
  texts: listingFieldTexts(
    { title, subtitle, summary: null, description: '' },
    keywordField,
  ),
  appName,
});

describe('suggestKeywordField', () => {
  const tracked = [
    item('k1', 'habits', 5),
    item('k2', 'sleep timer', 9),
    item('k3', 'focus', 7),
    item('k5', 'habit tracker', 3),
  ];
  const coverage = [
    row('k1', true),
    row('k2', true),
    row('k3', false),
    row('k5', false),
  ];

  it('writes a plural as its tracked singular', () => {
    expect(
      suggestKeywordField(tracked, coverage, undefined, listing()),
    ).toEqual({
      value: 'sleep timer,habit',
      charactersUsed: 'sleep timer,habit'.length,
      charactersLimit: 100,
      addedTerms: ['sleep timer', 'habit'],
    });
  });

  it('keeps a lone plural as tracked', () => {
    expect(
      suggestKeywordField(
        [item('k1', 'habits', 5)],
        [row('k1', true)],
        undefined,
        listing(),
      ).addedTerms,
    ).toEqual(['habits']);
  });

  it('never cuts a word that is not a plural', () => {
    const words = [
      'focus timer',
      'atlas quiz',
      'bonus',
      'status',
      'canvas',
      'news',
      'glasses',
      'series',
    ];
    const suggestion = suggestKeywordField(
      words.map((text, index) => item(`w${index}`, text, 20 - index)),
      words.map((_, index) => row(`w${index}`, true)),
      'en-US',
      listing(),
    );

    expect(suggestion.addedTerms).toEqual(words);
    for (const cut of [
      'focu',
      'atla',
      'bonu',
      'statu',
      'canva',
      'new',
      'glasse',
      'serie',
    ]) {
      expect(suggestion.value.split(/[ ,]/)).not.toContain(cut);
    }
  });

  it('keeps news when new is tracked too', () => {
    expect(
      suggestKeywordField(
        [item('k1', 'news app', 9), item('k2', 'new games', 4)],
        [row('k1', true), row('k2', false)],
        'en-US',
        listing(),
      ).addedTerms,
    ).toEqual(['news']);
  });

  it('leaves out the words the App Store ignores', () => {
    expect(
      suggestKeywordField(
        [
          item('k1', 'free vpn', 9),
          item('k2', 'gluten free recipes', 8),
          item('k3', 'free app', 7),
        ],
        [row('k1', true), row('k2', true), row('k3', true)],
        'en-US',
        listing(),
      ).addedTerms,
    ).toEqual(['vpn', 'gluten recipes']);
  });

  it('never suggests a possible brand or a price word', () => {
    expect(
      suggestKeywordField(
        [
          ...tracked,
          { ...item('k6', 'obsidian', 60, 'generic'), possibleBrand: true },
          item('k7', 'vpn gratuit', 50, 'generic'),
        ],
        [...coverage, row('k6', true), row('k7', true)],
        undefined,
        listing(),
      ).addedTerms,
    ).toEqual(['sleep timer', 'habit']);
  });

  it('keeps a short word whole when its stem is tracked', () => {
    expect(
      suggestKeywordField(
        [item('k1', 'ios widgets', 9), item('k2', 'io games', 4)],
        [row('k1', true), row('k2', false)],
        'en-US',
        listing(),
      ).addedTerms,
    ).toEqual(['ios widgets']);
  });

  it('keeps canvas whole when canva is tracked', () => {
    expect(
      suggestKeywordField(
        [item('k1', 'canvas drawing', 9), item('k2', 'canva', 4)],
        [row('k1', true), row('k2', false)],
        'en-US',
        listing(),
      ).addedTerms,
    ).toEqual(['canvas drawing']);
  });

  it('never turns a word into a competitor brand', () => {
    expect(
      suggestKeywordField(
        [item('k1', 'habits', 9), item('k2', 'habit', 4, 'competitorBrand')],
        [row('k1', true), row('k2', true)],
        'en-US',
        listing(),
      ).addedTerms,
    ).toEqual(['habits']);
  });

  it('never suggests a competitor brand', () => {
    expect(
      suggestKeywordField(
        [...tracked, item('k4', 'geoguessr', 50, 'competitorBrand')],
        [...coverage, row('k4', true)],
        undefined,
        listing(),
      ).addedTerms,
    ).toEqual(['sleep timer', 'habit']);
  });

  it('suggests a brand the owner marked generic', () => {
    expect(
      suggestKeywordField(
        [item('k4', 'geoguessr', 50, 'generic')],
        [row('k4', true)],
        undefined,
        listing(),
      ).addedTerms,
    ).toEqual(['geoguessr']);
  });

  it('names the localization it was built for', () => {
    expect(
      suggestKeywordField(tracked, coverage, 'es-MX', listing()),
    ).toMatchObject({
      localization: 'es-MX',
    });
  });

  it('keeps the words of a localization that is not english as they are', () => {
    const german = [item('k1', 'yoga kurs', 9)];

    expect(
      suggestKeywordField(german, [row('k1', true)], 'de', listing())
        .addedTerms,
    ).toEqual(['yoga kurs']);
  });

  describe('with words the listing already holds', () => {
    const added = (
      keywords: readonly string[],
      held: Parameters<typeof listing>[0],
      localization: AppStoreLocalization = 'en-US',
    ): string[] =>
      suggestKeywordField(
        keywords.map((text, index) => item(`k${index}`, text, 90 - index)),
        keywords.map((_, index) => row(`k${index}`, true)),
        localization,
        listing(held),
      ).addedTerms;

    it('leaves out the words of the title', () => {
      expect(
        added(
          ['fotoabzüge bestellen'],
          { title: 'FreePrints - Gratis Fotoabzüge' },
          'de',
        ),
      ).toEqual(['bestellen']);
    });

    it('suggests what a price keyword still needs once the title holds the price word', () => {
      expect(
        added(['gratis kochbuch'], { title: 'Gratis Rezepte Qam' }, 'de'),
      ).toEqual(['kochbuch']);
    });

    it('leaves out a price keyword whose price word is still missing', () => {
      expect(
        added(['gratis kochbuch'], { title: 'Rezepte Kochbuch' }, 'de'),
      ).toEqual([]);
    });

    it('leaves out the words of the subtitle and the saved field', () => {
      expect(
        added(['photo collage maker'], {
          subtitle: 'Photo prints',
          keywordField: 'poster,wall collage',
        }),
      ).toEqual(['maker']);
    });

    it('leaves out a word whose singular or plural is listed', () => {
      expect(
        added(['photo collage', 'frames shop'], { title: 'Photos in a Frame' }),
      ).toEqual(['collage', 'shop']);
    });

    it('leaves out a word inside a title written without spaces', () => {
      expect(
        added(['写真 コラージュ'], { title: '写真編集アプリ' }, 'ja'),
      ).toEqual(['コラージュ']);
    });

    it('writes the same missing word once', () => {
      expect(
        added(['photo collage', 'lab collage', 'poster'], {
          title: 'Photo Lab',
        }),
      ).toEqual(['collage', 'poster']);
    });

    it('adds no empty term when every word is held', () => {
      expect(added(['photo lab', 'the app'], { title: 'Lab Photo' })).toEqual(
        [],
      );
    });

    it('leaves out the words Apple ignores and the ending of an apostrophe', () => {
      expect(added(["kid's planner", 'to do list'], {})).toEqual([
        'kid planner',
        'do list',
      ]);
    });

    it('leaves out a keyword that still needs a word of the app name', () => {
      expect(
        added(['photo collage', 'poster'], {
          title: 'Qam Fotolabor',
          appName: 'Qam Photo Lab',
        }),
      ).toEqual(['poster']);
    });

    it('leaves out a keyword whose singular is a word of the app name', () => {
      expect(
        suggestKeywordField(
          [item('k1', 'photo prints', 9), item('k2', 'print', 4)],
          [row('k1', true), row('k2', false)],
          'en-US',
          listing({ title: 'Druck Labor', appName: 'Print Lab' }),
        ).addedTerms,
      ).toEqual([]);
    });

    it('keeps a keyword that shares only a common word with the app name', () => {
      expect(
        added(['new recipes'], { title: 'Koch Labor', appName: 'New Lab' }),
      ).toEqual(['new recipes']);
    });
  });

  describe('with words two keywords share', () => {
    const suggest = (
      keywords: readonly string[],
      keywordField = '',
      localization: AppStoreLocalization = 'en-US',
    ): KeywordFieldSuggestion =>
      suggestKeywordField(
        keywords.map((text, index) => item(`k${index}`, text, 90 - index)),
        keywords.map((_, index) => row(`k${index}`, true)),
        localization,
        listing({ keywordField }),
      );
    const savedWith = (room: number): string => 'x'.repeat(100 - room);

    it.each([
      [['brain', 'number', 'merge number'], 'brain,number,merge'],
      [['fast food', 'food'], 'fast food'],
      [['food', 'fast food'], 'food,fast'],
      [['bird id', 'bird sounds'], 'bird id,sounds'],
      [['photo frames', 'frame shop'], 'photo frame,shop'],
      [['photos photo editor', 'photo'], 'photo editor'],
    ])('writes each word of %j once', (keywords, value) => {
      expect(suggest(keywords).value).toBe(value);
    });

    it('leaves out only the words the App Store matches by itself', () => {
      expect(suggest(['sugar free radar']).value).toBe('sugar radar');
    });

    it('keeps a letter the keyword needs beside a word the title holds', () => {
      const { value } = suggestKeywordField(
        [item('k0', 'can bus t shirt', 90)],
        [row('k0', true)],
        'en-US',
        listing({ title: 'Bus', keywordField: 'prints' }),
      );

      expect(value).toBe('can t shirt');
    });

    it('keeps a shared word with the first keyword that fits the saved field', () => {
      const saved = savedWith(12);
      const { addedTerms } = suggest(['bird identifier', 'bird song'], saved);

      expect(addedTerms).toEqual(['bird song', 'identifier']);
      expect(packKeywordField([saved, ...addedTerms])).toEqual([
        saved,
        'bird song',
      ]);
    });

    it('names a shared word once when no keyword fits the saved field', () => {
      expect(
        suggest(['bird identifier', 'bird song', 'nest'], savedWith(4))
          .addedTerms,
      ).toEqual(['bird identifier', 'nest']);
    });

    it('fills a word a left out keyword still needs behind the words that fit', () => {
      const saved = savedWith(18);
      const { addedTerms } = suggest(
        ['merge number puzzle', 'number', 'number maze'],
        saved,
      );

      expect(addedTerms).toEqual(['number', 'maze', 'merge puzzle']);
      expect(packKeywordField([saved, ...addedTerms])).toEqual([
        saved,
        'number',
        'maze',
      ]);
    });

    it('stays within 100 code points and never repeats a word', () => {
      const keywords = Array.from({ length: 40 }, (_, index) =>
        [`früh${index % 7}`, `日記${index}`, `tägl${index % 11}`].join(' '),
      );
      const { value, addedTerms, charactersUsed } = suggest(
        keywords,
        'notiz,früh1',
        'de',
      );
      const field = packKeywordField(['notiz', 'früh1', ...addedTerms]);
      const words = tokenize(field.join(','));

      expect(charactersUsed).toBe(keywordFieldChars(addedTerms));
      expect(charactersUsed).toBeLessThanOrEqual(100);
      expect(new Set(tokenize(value)).size).toBe(tokenize(value).length);
      expect(new Set(words).size).toBe(words.length);
      expect(addedTerms.slice(0, field.length - 2)).toEqual(field.slice(2));
    });
  });
});
