import { MetadataField } from '@asobeast/shared';
import { judgeFields, wordsSplit } from './localized-coverage';

const english = [
  { field: 'title' as const, value: 'Where Am I? GeoGuess Map Quiz' },
  { field: 'subtitle' as const, value: 'World Geography Trivia Game' },
];
const polish = {
  localization: 'pl',
  surfaces: [
    { field: 'title' as const, value: 'Where Am I? Quiz Geograficzny' },
    { field: 'subtitle' as const, value: 'Mapa Świata: Zgadnij Kraj' },
  ],
};

describe('judgeFields', () => {
  it('covers a field through a localization and names it', () => {
    expect(judgeFields('quiz geograficzny', english, [polish])).toEqual([
      { field: 'title', covered: true, localization: 'pl' },
      { field: 'subtitle', covered: false },
    ]);
  });

  it('never combines words across localizations or fields', () => {
    expect(judgeFields('geoguess świata', english, [polish])).toEqual([
      { field: 'title', covered: false },
      { field: 'subtitle', covered: false },
    ]);
  });

  it('marks a field it could not read in any listing as unread', () => {
    const unread = [english[0], { ...english[1], value: '', unread: true }];
    const unreadPolish = {
      ...polish,
      surfaces: [
        polish.surfaces[0],
        { ...polish.surfaces[1], value: '', unread: true },
      ],
    };

    expect(judgeFields('world geography', unread, [polish])).toEqual([
      { field: 'title', covered: false },
      { field: 'subtitle', covered: false, unread: true },
    ]);
    expect(judgeFields('world geography', english, [unreadPolish])).toEqual([
      { field: 'title', covered: false },
      { field: 'subtitle', covered: true },
    ]);
    expect(judgeFields('mapa', english, [unreadPolish])).toEqual([
      { field: 'title', covered: false },
      { field: 'subtitle', covered: false, unread: true },
    ]);
  });

  it('prefers the default listing and adds no localization key', () => {
    expect(judgeFields('map quiz', english, [polish])).toEqual([
      { field: 'title', covered: true },
      { field: 'subtitle', covered: false },
    ]);
  });

  it('takes the first localization that covers a field', () => {
    const french = {
      localization: 'fr',
      surfaces: [{ field: 'title' as const, value: 'Quiz Geograficzny Monde' }],
    };

    expect(
      judgeFields('quiz geograficzny', english, [french, polish])[0],
    ).toEqual({ field: 'title', covered: true, localization: 'fr' });
  });

  it('covers the keyword field through the field of another localization', () => {
    const withField = [
      ...english,
      { field: 'keywordField' as const, value: 'atlas' },
    ];
    const withLocalizedField = {
      localization: 'pl',
      surfaces: [
        ...polish.surfaces,
        { field: 'keywordField' as const, value: 'zgadnij,mapa' },
      ],
    };

    expect(judgeFields('zgadnij', withField, [withLocalizedField])[2]).toEqual({
      field: 'keywordField',
      covered: true,
      localization: 'pl',
    });
  });
});

describe('wordsSplit', () => {
  const surfaces = [
    { field: 'title' as const, value: 'GeoGuess Map Quiz' },
    { field: 'subtitle' as const, value: 'World Trivia' },
  ];

  it('finds every word of a keyword across the fields of one listing', () => {
    expect(wordsSplit('quiz world', surfaces, [])).toBe(true);
    expect(wordsSplit('quiz atlas', surfaces, [])).toBe(false);
  });

  it('needs no word the App Store matches anyway', () => {
    const title = (value: string) => [{ field: 'title' as const, value }];
    expect(
      wordsSplit('dating apps', title('Tinder Dating App: Date & Chat'), []),
    ).toBe(true);
    expect(wordsSplit('puzzle games', title('Notably: Puzzle Game'), [])).toBe(
      true,
    );
    expect(
      wordsSplit(
        'brain teaser',
        [{ field: 'subtitle' as const, value: 'Brain teasers daily' }],
        [],
      ),
    ).toBe(true);
    expect(wordsSplit('to do list', title('Do List'), [])).toBe(true);
    expect(wordsSplit("kid's planner", title('Kid Planner'), [])).toBe(true);
    expect(wordsSplit('kid s planner', title('Kid Planner'), [])).toBe(true);
  });

  it('still needs a word the listing does not hold', () => {
    const title = (value: string) => [{ field: 'title' as const, value }];
    expect(wordsSplit('free apps', title('Free Apps Finder'), [])).toBe(false);
    expect(wordsSplit('vitamin d', title('Vitamin Tracker'), [])).toBe(false);
    expect(wordsSplit('video download', title('Video Editor'), [])).toBe(false);
    expect(wordsSplit('to do list', title('Grocery List'), [])).toBe(false);
    expect(wordsSplit('do not disturb', title('Disturb'), [])).toBe(false);
    expect(wordsSplit('will maker', title('Maker'), [])).toBe(false);
    expect(wordsSplit('will maker', title('Will Maker'), [])).toBe(true);
    expect(wordsSplit('design t shirt', title('Design Shirt'), [])).toBe(false);
  });

  it('reads a spaceless word inside a listing word as coverage does', () => {
    expect(
      wordsSplit(
        '家計簿 貯金',
        [
          { field: 'title' as const, value: '家計簿アプリ' },
          { field: 'subtitle' as const, value: '貯金' },
        ],
        [],
      ),
    ).toBe(true);
    expect(
      wordsSplit(
        '家計簿 貯金',
        [{ field: 'title' as const, value: '家計簿アプリ' }],
        [],
      ),
    ).toBe(false);
  });

  it('reads only the fields it is given', () => {
    const strong = new Set<MetadataField>(['title', 'subtitle']);
    expect(
      wordsSplit(
        'photo editor',
        [
          { field: 'title' as const, value: 'Photo Lab' },
          { field: 'subtitle' as const, value: 'Editor tools' },
        ],
        [],
        strong,
      ),
    ).toBe(true);
    const inField = [
      { field: 'title' as const, value: 'Photo Lab' },
      { field: 'keywordField' as const, value: 'editor' },
    ];
    expect(wordsSplit('photo editor', inField, [], strong)).toBe(false);
    expect(wordsSplit('photo editor', inField, [])).toBe(true);
    expect(
      wordsSplit(
        'photo editor',
        [{ field: 'title' as const, value: 'Photo Lab' }],
        [
          {
            localization: 'de-DE',
            surfaces: [{ field: 'subtitle' as const, value: 'Editor' }],
          },
        ],
        strong,
      ),
    ).toBe(false);
    expect(
      wordsSplit(
        '家計簿 貯金',
        [
          { field: 'title' as const, value: '家計簿アプリ' },
          { field: 'subtitle' as const, value: '貯金' },
        ],
        [],
        strong,
      ),
    ).toBe(true);
  });

  it('never combines the words of two localizations', () => {
    expect(wordsSplit('geoguess świata', english, [polish])).toBe(false);
  });

  it('never reads a plural from another localization as present', () => {
    const spanish = {
      localization: 'es-MX',
      surfaces: [{ field: 'title' as const, value: 'Puzzle Games' }],
    };
    expect(
      wordsSplit(
        'puzzle game',
        [{ field: 'title' as const, value: 'Brain Puzzle' }],
        [{ ...spanish, surfaces: [{ field: 'title', value: 'Games' }] }],
      ),
    ).toBe(false);
    expect(
      wordsSplit(
        'puzzle game',
        [{ field: 'title' as const, value: 'Brain Puzzle' }],
        [spanish],
      ),
    ).toBe(true);
  });

  it('never calls a keyword without words split', () => {
    expect(wordsSplit('', surfaces, [])).toBe(false);
    expect(wordsSplit(' · ', surfaces, [])).toBe(false);
  });
});
