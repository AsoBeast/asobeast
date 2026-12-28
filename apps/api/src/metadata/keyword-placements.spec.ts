import { Store } from '@prisma/client';
import { MetadataField, TrackedKeywordItem } from '@asobeast/shared';
import { ListingTexts } from '../apps/listing-texts';
import { buildListingAudit } from './listing-audit-builder';
import { inputs, sourcesOf, texts, tracked } from './listing-audit.fixture';
import { fieldSwaps } from './field-swap';
import { swapFactsOf } from './swap-facts';
import {
  KeywordPlacement,
  keywordPlacements,
  marketPlacements,
  placementPurpose,
  PlacementPurpose,
  SWAP_MAX_KEEPS,
} from './keyword-placements';

const placementsOf = (
  store: Store,
  view: ListingTexts,
  keyword: TrackedKeywordItem,
  options: {
    appName?: string;
    keywordField?: string[];
    fieldLocalization?: string;
    imported?: string[];
    purpose?: PlacementPurpose;
    others?: TrackedKeywordItem[];
    adFree?: boolean;
  } = {},
): KeywordPlacement[] => {
  const audit = inputs(store, view, {
    active: [keyword, ...(options.others ?? [])],
    sources: sourcesOf(
      view,
      options.keywordField
        ? [
            {
              localization: options.fieldLocalization ?? 'en-US',
              phrases: options.keywordField,
            },
          ]
        : [],
      options.imported ?? ['en-US'],
    ),
    ...(options.appName ? { appName: options.appName } : {}),
    ...(options.adFree === undefined ? {} : { adFree: options.adFree }),
  });
  const built = buildListingAudit(audit);
  return keywordPlacements({
    audit,
    built,
    keyword,
    purpose: options.purpose ?? 'cover',
    swaps: fieldSwaps(swapFactsOf(audit, built, audit.active)),
  });
};

const inField = (
  placements: KeywordPlacement[],
  field: MetadataField,
): KeywordPlacement => {
  const placement = placements.find((entry) => entry.field === field);
  if (!placement) throw new Error(`no ${field} placement`);
  return placement;
};

describe('keywordPlacements', () => {
  describe('a keyword field asobeast has not seen saved', () => {
    const listing = texts({
      title: 'Daily Planner Pro: Notes App',
      subtitle: 'Agenda, tasks and calendar',
    });
    const fieldOf = (options: Parameters<typeof placementsOf>[3]) =>
      inField(
        placementsOf(
          Store.APP_STORE,
          listing,
          tracked('habit journal'),
          options,
        ),
        'keywordField',
      );
    const unsaved = {
      room: false,
      free: 0,
      after: null,
      blockedBy: ['keyword-field-unsaved'],
    };

    it('App Store: an unsaved keyword field takes nothing', () => {
      expect(fieldOf({ imported: [] })).toMatchObject({
        ...unsaved,
        words: 'habit,journal',
        needs: 13,
      });
    });

    it('App Store: a saved keyword field still takes the words', () => {
      expect(fieldOf({ keywordField: ['widget'], imported: [] })).toMatchObject(
        {
          room: true,
          free: 94,
          after: 'widget,habit,journal',
          blockedBy: [],
        },
      );
    });

    it('App Store: the keyword field of another localization does not count as saved', () => {
      expect(
        fieldOf({
          keywordField: ['widget'],
          fieldLocalization: 'es-MX',
          imported: [],
        }),
      ).toMatchObject(unsaved);
    });

    it('App Store: an imported empty keyword field takes the words', () => {
      expect(fieldOf({ imported: ['en-US'] })).toMatchObject({
        room: true,
        free: 100,
        blockedBy: [],
      });
    });

    it('App Store: an import that did not serve the localization leaves it unknown', () => {
      expect(fieldOf({ imported: ['en-GB'] })).toMatchObject(unsaved);
    });
  });

  describe('a price word', () => {
    const listing = texts({ title: 'Sound Booster', subtitle: 'Louder audio' });

    it('App Store: goes into no field, the unsaved keyword field included', () => {
      const placements = placementsOf(
        Store.APP_STORE,
        listing,
        tracked('vpn gratuit'),
        { imported: [] },
      );

      expect(placements.map(({ blockedBy }) => blockedBy)).toEqual([
        ['price-term'],
        ['price-term'],
        ['price-term'],
      ]);
    });

    it('App Store: blocks nothing when only the other words are missing', () => {
      const placements = placementsOf(
        Store.APP_STORE,
        texts({ title: 'Sound Booster Gratuit', subtitle: 'Louder audio' }),
        tracked('volume gratuit'),
      );

      expect(inField(placements, 'subtitle')).toMatchObject({
        words: 'volume',
        blockedBy: [],
      });
    });

    it('Play: stays out of the title and the short description only', () => {
      const placements = placementsOf(
        Store.GOOGLE_PLAY,
        listing,
        tracked('vpn gratuit'),
      );

      expect(inField(placements, 'title').blockedBy).toEqual(['price-term']);
      expect(inField(placements, 'shortDescription').blockedBy).toEqual([
        'price-term',
      ]);
      expect(inField(placements, 'description').blockedBy).toEqual([]);
    });
  });

  describe('a keyword that offers the app for free', () => {
    const scanner = (price?: number | null) =>
      texts({
        title: 'QR Code & Barcode Scanner PRO',
        summary: 'Scan and create codes on the go, with no ads',
        description: 'Scan any code in a second.',
        price,
      });
    const descriptionBlocks = (
      keyword: string,
      price?: number | null,
      adFree?: boolean,
    ) =>
      inField(
        placementsOf(Store.GOOGLE_PLAY, scanner(price), tracked(keyword), {
          adFree,
        }),
        'description',
      ).blockedBy;

    it('Play: goes into no field of a paid app', () => {
      const placements = placementsOf(
        Store.GOOGLE_PLAY,
        scanner(9.99),
        tracked('free qr scanner'),
      );

      expect(placements.map(({ blockedBy }) => blockedBy)).toEqual([
        ['price-term'],
        ['price-term'],
        ['price-term'],
      ]);
    });

    it('Play: a price word of another language stays out of a paid description too', () => {
      expect(descriptionBlocks('lector qr gratis', 9.99)).toEqual([
        'price-term',
      ]);
    });

    it.each([
      ['free', 0],
      ['of an unknown price', null],
      ['without a recorded price', undefined],
    ])(
      'Play: still goes into the description of an app that is %s',
      (_, price) => {
        expect(descriptionBlocks('free qr scanner', price)).toEqual([]);
      },
    );

    it('Play: a paid app may still say it is ad free', () => {
      expect(descriptionBlocks('ad free qr scanner', 9.99, true)).toEqual([]);
    });
  });

  describe('a keyword that promises an app without ads', () => {
    const quiz = texts({
      title: 'Brain Trainer',
      subtitle: 'Daily puzzles',
      summary: 'Number puzzles for every day',
      description: 'Thousands of puzzles to train your brain.',
    });
    const blocks = (keyword: string, store: Store, adFree?: boolean) =>
      placementsOf(store, quiz, tracked(keyword), {
        adFree,
        keywordField: ['logic'],
      }).map(({ field, blockedBy }) => [field, blockedBy]);

    it.each([
      ['shows ads', false],
      ['says nothing about ads', undefined],
    ])('Play: goes into no field of an app that %s', (_, adFree) => {
      expect(blocks('quiz no ads', Store.GOOGLE_PLAY, adFree)).toEqual([
        ['title', ['ads-claim']],
        ['shortDescription', ['ads-claim']],
        ['description', ['ads-claim']],
      ]);
    });

    it('Play: still goes into an app that shows no ads', () => {
      expect(blocks('quiz no ads', Store.GOOGLE_PLAY, true)).toEqual([
        ['title', []],
        ['shortDescription', []],
        ['description', []],
      ]);
    });

    it('App Store: goes into the keyword field only, which nobody reads', () => {
      expect(blocks('quiz no ads', Store.APP_STORE)).toEqual([
        ['subtitle', ['ads-claim']],
        ['keywordField', []],
        ['title', ['ads-claim']],
      ]);
    });

    it('leaves every other keyword advised', () => {
      expect(
        blocks('quiz offline', Store.GOOGLE_PLAY, false).map(
          ([, blockedBy]) => blockedBy,
        ),
      ).toEqual([[], [], []]);
    });
  });

  describe('words in a script the field does not use', () => {
    const flags = (
      store: Store,
      keyword: string,
      view: Partial<ListingTexts>,
    ) =>
      Object.fromEntries(
        placementsOf(store, texts(view), tracked(keyword), {
          keywordField: ['calendar'],
        }).map(({ field, otherScript }) => [field, otherScript]),
      );

    it('marks a Georgian word for an English listing', () => {
      expect(
        flags(Store.GOOGLE_PLAY, 'თარჯიმანი', {
          title: 'Oxford Dictionary',
          summary: 'Offline English dictionary',
          description: 'Clear definitions.',
        }),
      ).toEqual({ title: true, shortDescription: true, description: true });
    });

    it('leaves a field that already mixes both scripts alone', () => {
      expect(
        flags(Store.GOOGLE_PLAY, 'اردو ٹائپنگ', {
          title: 'Easy Keyboard اردو',
          summary: 'Type fast',
          description: '',
        }),
      ).toEqual({ shortDescription: true });
    });

    it('judges an empty subtitle by the title and leaves the hidden keyword field alone', () => {
      expect(
        flags(Store.APP_STORE, '巴士', { title: 'MyTransport', subtitle: '' }),
      ).toEqual({ title: true, subtitle: true });
      expect(
        flags(Store.APP_STORE, '巴士', { title: '香港交通', subtitle: '' }),
      ).toEqual({});
    });

    it('leaves a Latin word alone, which every market reads', () => {
      expect(
        flags(Store.GOOGLE_PLAY, 'pdf', {
          title: 'Сканер',
          summary: 'Сканируйте всё',
          description: 'Сканер документов.',
        }),
      ).toEqual({});
    });

    it('reads Chinese characters and kana as one script', () => {
      expect(
        flags(Store.GOOGLE_PLAY, '占い', {
          title: '今日運勢',
          summary: '毎日',
          description: '運勢',
        }),
      ).toEqual({});
    });
  });

  describe('App Store: a claim nobody can verify', () => {
    const listing = texts({
      title: 'WireVPN: Fast VPN Proxy',
      subtitle: 'Private browsing',
    });
    const blocksFor = (keyword: string, field: MetadataField, view = listing) =>
      inField(
        placementsOf(Store.APP_STORE, view, tracked(keyword), {
          keywordField: ['tunnel'],
        }),
        field,
      ).blockedBy;

    it('stays out of the subtitle and the title', () => {
      expect(blocksFor('best vpn', 'subtitle')).toEqual(['policy-term']);
      expect(blocksFor('best vpn', 'title')).toEqual(['policy-term']);
    });

    it('may go into the keyword field, which nobody reads', () => {
      expect(blocksFor('best vpn', 'keywordField')).toEqual([]);
    });

    it('blocks a claim of several words only where the field would hold it whole', () => {
      const titled = (subtitle: string) =>
        blocksFor(
          'number one puzzle',
          'subtitle',
          texts({ title: 'Number Blocks', subtitle }),
        );

      expect(titled('Daily challenges')).toEqual([]);
      expect(titled('Daily number')).toEqual(['policy-term']);
    });

    it('blocks the word of a fixed phrase only where it would stand alone', () => {
      const apart = texts({ title: 'Friend Quiz', subtitle: 'Fun for groups' });
      const whole = texts({ title: 'Quiz', subtitle: 'Fun for groups' });

      expect(blocksFor('best friend quiz', 'subtitle', apart)).toEqual([
        'policy-term',
      ]);
      expect(blocksFor('best friend quiz', 'subtitle', whole)).toEqual([]);
    });

    it('never blocks the other words of a claim the listing already makes', () => {
      const claimed = texts({ title: 'Best Planner', subtitle: 'Daily tasks' });

      expect(blocksFor('best habit planner', 'subtitle', claimed)).toEqual([]);
    });
  });

  it.each(['no 1 vpn', 'number 1 vpn', 'vpn no. 1', 'no1 vpn'])(
    'Play: the rank claim in %s goes into the full description only',
    (keyword) => {
      const placements = placementsOf(
        Store.GOOGLE_PLAY,
        texts({ title: 'WireGuard', summary: 'Private browsing' }),
        tracked(keyword),
      );

      expect(inField(placements, 'title').blockedBy).toEqual(['policy-term']);
      expect(inField(placements, 'shortDescription').blockedBy).toEqual([
        'policy-term',
      ]);
      expect(inField(placements, 'description').blockedBy).toEqual([]);
    },
  );

  it('Play: a policy term blocks the title and the short description', () => {
    const placements = placementsOf(
      Store.GOOGLE_PLAY,
      texts({
        title: 'Secure Tunnel',
        summary: 'Fast private browsing for every trip you take',
        description: 'Browse safely on any network.',
      }),
      tracked('free vpn'),
    );

    expect(inField(placements, 'title').blockedBy).toEqual(['policy-term']);
    expect(inField(placements, 'shortDescription').blockedBy).toEqual([
      'policy-term',
    ]);
    const description = inField(placements, 'description');
    expect(description.blockedBy).toEqual([]);
    expect(description.after).toBe('Browse safely on any network. free vpn');
  });

  it('Play: adds the whole phrase', () => {
    const placements = placementsOf(
      Store.GOOGLE_PLAY,
      texts({ title: 'Vpn Shield', summary: 'Browse with care' }),
      tracked('secure vpn'),
    );

    expect(placements.map((placement) => placement.field)).toEqual([
      'title',
      'shortDescription',
      'description',
    ]);
    expect(placements.map((placement) => placement.words)).toEqual([
      'secure vpn',
      'secure vpn',
      'secure vpn',
    ]);
  });

  it('App Store: adds only the words the localization lacks', () => {
    const placements = placementsOf(
      Store.APP_STORE,
      texts({ title: 'Photo Lab' }),
      tracked('photo editor'),
    );

    expect(
      placements.map((placement) => [placement.field, placement.words]),
    ).toEqual([
      ['subtitle', 'editor'],
      ['keywordField', 'editor'],
      ['title', 'editor'],
    ]);
  });

  it('App Store: a title word in the subtitle would be a repeat', () => {
    const placements = placementsOf(
      Store.APP_STORE,
      texts({ title: 'Photo Lab', subtitle: 'Retouch and share' }),
      tracked('photo editor'),
    );

    expect(
      placements.every((placement) => !placement.words.includes('photo')),
    ).toBe(true);
    const subtitle = inField(placements, 'subtitle');
    expect(subtitle.blockedBy).toEqual([]);
    expect(subtitle.after).toBe('Retouch and share editor');
  });

  it('App Store: a generic word stays out of the keyword field', () => {
    const placements = placementsOf(
      Store.APP_STORE,
      texts({ title: 'Snapshot Pro' }),
      tracked('camera app'),
    );

    expect(inField(placements, 'keywordField')).toMatchObject({
      words: 'camera',
      blockedBy: [],
    });
    expect(inField(placements, 'subtitle')).toMatchObject({
      words: 'camera',
      blockedBy: [],
    });
  });

  describe('App Store: words the store matches anyway', () => {
    const notably = texts({
      title: 'Notably',
      subtitle: 'Write, plan and organize',
    });
    const placed = (keyword: string, title?: string) =>
      placementsOf(
        Store.APP_STORE,
        title ? texts({ title }) : notably,
        tracked(keyword),
        { keywordField: ['habit'] },
      );

    it.each([
      ['to do list', 'do,list'],
      ['guess the country', 'guess,country'],
      ["kid's planner", 'kid,planner'],
      ['kid s planner', 'kid,planner'],
      ['do not disturb', 'do,not,disturb'],
      ['all in one', 'all,one'],
      ['off road games', 'off,road,games'],
    ])(
      'adds to the keyword field the content words of "%s"',
      (keyword, words) => {
        expect(inField(placed(keyword), 'keywordField')).toMatchObject({
          words,
          blockedBy: [],
        });
      },
    );

    it('never advises the word free', () => {
      const placements = placed('free notes');
      expect(inField(placements, 'subtitle').words).toBe('notes');
      expect(
        placements.every((placement) => !placement.words.includes('free')),
      ).toBe(true);
    });

    it('adds the loan of loan app to the keyword field', () => {
      expect(inField(placed('loan app', 'Kuda'), 'keywordField')).toMatchObject(
        { words: 'loan', blockedBy: [] },
      );
    });

    it('advises the will of will maker', () => {
      expect(inField(placed('will maker'), 'subtitle').words).toBe(
        'will maker',
      );
      expect(inField(placed('will maker'), 'keywordField').words).toBe(
        'will,maker',
      );
    });

    it.each(['free apps', 'free', 'app', 'the', 'to the', 'a an the'])(
      'blocks "%s", a keyword made only of free words',
      (keyword) => {
        expect(placed(keyword).map((placement) => placement.blockedBy)).toEqual(
          [['only-free-words'], ['only-free-words'], ['only-free-words']],
        );
      },
    );
  });

  describe('App Store: missing words that say nothing alone', () => {
    const blocksOf = (
      keyword: string,
      title: string,
      purpose: PlacementPurpose = 'cover',
    ) =>
      Object.fromEntries(
        placementsOf(Store.APP_STORE, texts({ title }), tracked(keyword), {
          purpose,
        }).map(({ field, blockedBy }) => [field, blockedBy]),
      );

    it.each([
      ['chess com', 'Pocket Chess'],
      ['i am sober', 'Sober Counter'],
      ['e reader', 'Ebook Reader'],
      ['to do list', 'Shopping List'],
      ['fifa 3', 'Fifa Manager'],
    ])('keeps the rest of "%s" out of text people read', (keyword, title) => {
      expect(blocksOf(keyword, title)).toEqual({
        subtitle: ['leftover-words'],
        keywordField: [],
        title: ['leftover-words'],
      });
    });

    it('blocks them when a covered keyword moves to a stronger field', () => {
      expect(blocksOf('chess com', 'Pocket Chess', 'strengthen')).toEqual({
        subtitle: ['leftover-words'],
        title: ['leftover-words'],
      });
    });

    it.each([
      ['this or that', 'Party Quiz'],
      ['habit tracker', 'Habit Diary'],
      ['家計簿 金', '家計簿'],
    ])('still offers "%s"', (keyword, title) => {
      expect(blocksOf(keyword, title).subtitle).toEqual([]);
    });

    it('leaves Google Play, which gets the whole phrase, alone', () => {
      const placements = placementsOf(
        Store.GOOGLE_PLAY,
        texts({ title: 'Pocket Chess' }),
        tracked('chess com'),
      );

      expect(placements.flatMap(({ blockedBy }) => blockedBy)).not.toContain(
        'leftover-words',
      );
    });
  });

  describe('App Store: a spaceless word the listing holds', () => {
    it('adds only the word the title does not hold', () => {
      const placements = placementsOf(
        Store.APP_STORE,
        texts({ title: '家計簿アプリ' }),
        tracked('家計簿 貯金'),
      );
      expect(placements.map((placement) => placement.words)).toEqual([
        '貯金',
        '貯金',
        '貯金',
      ]);
    });

    it('reads a Korean particle form as the word', () => {
      const placements = placementsOf(
        Store.APP_STORE,
        texts({ title: '계좌이체를 확인' }),
        tracked('계좌이체 한도'),
      );
      expect(inField(placements, 'subtitle').words).toBe('한도');
    });

    it('strengthens with only the word the title does not hold', () => {
      const placements = placementsOf(
        Store.APP_STORE,
        texts({ title: '家計簿アプリ' }),
        tracked('家計簿 貯金'),
        { keywordField: ['家計簿 貯金'], purpose: 'strengthen' },
      );
      expect(inField(placements, 'subtitle').words).toBe('貯金');
    });

    it('never reads a spaced word inside a longer one', () => {
      const placements = placementsOf(
        Store.APP_STORE,
        texts({ title: 'Photolab' }),
        tracked('lab tools'),
      );
      expect(inField(placements, 'subtitle').words).toBe('lab tools');
    });
  });

  describe('App Store: the form of a word the listing holds', () => {
    it('names the listed form of a word it leaves out', () => {
      const placement = inField(
        placementsOf(
          Store.APP_STORE,
          texts({ title: 'Lumen Editor' }),
          tracked('photo editors'),
        ),
        'subtitle',
      );

      expect(placement.words).toBe('photo');
      expect(placement.forms).toEqual({ editors: 'editor' });
    });

    it('leaves forms out when the listing holds the exact word', () => {
      const placement = inField(
        placementsOf(
          Store.APP_STORE,
          texts({ title: 'Lumen Editor' }),
          tracked('photo editor'),
        ),
        'subtitle',
      );

      expect(placement.words).toBe('photo');
      expect(placement).not.toHaveProperty('forms');
    });

    it('strengthens with the words the strong fields lack in any number form', () => {
      const placement = inField(
        placementsOf(
          Store.APP_STORE,
          texts({ title: 'Lumen Editor' }),
          tracked('photo editors'),
          { keywordField: ['photo editors'], purpose: 'strengthen' },
        ),
        'subtitle',
      );

      expect(placement.words).toBe('photo');
      expect(placement.forms).toEqual({ editors: 'editor' });
    });

    it('names the token a spaceless word sits in', () => {
      const placement = inField(
        placementsOf(
          Store.APP_STORE,
          texts({ title: '写真加工' }),
          tracked('写真 フィルター'),
        ),
        'subtitle',
      );

      expect(placement.words).toBe('フィルター');
      expect(placement.forms).toEqual({ 写真: '写真加工' });
    });
  });

  it('App Store: the own brand blocks the keyword field', () => {
    const placements = placementsOf(
      Store.APP_STORE,
      texts({ title: 'Photo Studio' }),
      tracked('snap camera'),
      { appName: 'Snap' },
    );

    expect(inField(placements, 'keywordField').blockedBy).toEqual([
      'contains-own-brand',
    ]);
  });

  it('a phrase longer than the field is too long', () => {
    const placements = placementsOf(
      Store.APP_STORE,
      texts({ title: 'Lab' }),
      tracked('professional photography retouching'),
    );

    const subtitle = inField(placements, 'subtitle');
    expect(subtitle.blockedBy).toEqual(['too-long']);
    expect(subtitle.room).toBe(false);
    expect(subtitle.after).toBeNull();
  });

  it('room is false when the words fit the limit but not the free characters', () => {
    const placements = placementsOf(
      Store.APP_STORE,
      texts({ title: 'Studio', subtitle: 'Retouch and share your art' }),
      tracked('film look'),
    );

    const subtitle = inField(placements, 'subtitle');
    expect(subtitle).toMatchObject({
      words: 'film look',
      needs: 10,
      free: 4,
      room: false,
      after: null,
      blockedBy: [],
    });
  });

  it('names the words a swap in a full field has to keep', () => {
    const [subtitle] = placementsOf(
      Store.APP_STORE,
      texts({ title: 'Studio', subtitle: 'Retouch and share your art' }),
      tracked('film look'),
      { others: [{ ...tracked('retouch'), latestPosition: 14 }] },
    );

    expect(subtitle).toMatchObject({
      field: 'subtitle',
      room: false,
      blockedBy: [],
      keeps: ['retouch'],
    });
  });

  it('offers a swap that frees exactly the characters it needs', () => {
    const swapped = (text: string) =>
      inField(
        placementsOf(
          Store.APP_STORE,
          texts({ title: 'Studio', subtitle: 'Retouch and share your art' }),
          tracked(text),
          {
            others: ['retouch', 'share'].map((word) => ({
              ...tracked(word),
              latestPosition: 14,
            })),
          },
        ),
        'subtitle',
      );

    expect(swapped('filmphotobok')).toMatchObject({ needs: 13, blockedBy: [] });
    expect(swapped('filmphotobook')).toMatchObject({
      needs: 14,
      blockedBy: ['nothing-to-replace'],
    });
  });

  it('blocks a full field with too few words to give up', () => {
    const placements = placementsOf(
      Store.APP_STORE,
      texts({ title: 'Studio', subtitle: 'Retouch and share your art' }),
      tracked('film look'),
      {
        others: ['retouch', 'share', 'art'].map((word) => ({
          ...tracked(word),
          latestPosition: 14,
        })),
      },
    );

    expect(inField(placements, 'subtitle').blockedBy).toEqual([
      'nothing-to-replace',
    ]);
  });

  it('counts the characters a field is over its limit against a swap', () => {
    const swapped = (subtitle: string) =>
      inField(
        placementsOf(
          Store.APP_STORE,
          texts({ title: 'Studio', subtitle }),
          tracked('filmlook'),
          {
            others: ['retouch', 'share'].map((word) => ({
              ...tracked(word),
              latestPosition: 14,
            })),
          },
        ),
        'subtitle',
      );

    expect(swapped('Retouch and share your paint')).toMatchObject({
      free: 2,
      blockedBy: [],
    });
    expect(swapped('Retouch and share and the big arts')).toMatchObject({
      free: 0,
      blockedBy: ['nothing-to-replace'],
    });
  });

  describe('a full description with many words to keep', () => {
    const wordsOf = (count: number) =>
      Array.from({ length: count }, (_, index) => `word${index}`);
    const swapKeeping = (count: number) => {
      const kept = wordsOf(count);
      const filler = 'filler '.repeat(600);
      return inField(
        placementsOf(
          Store.GOOGLE_PLAY,
          texts({
            title: 'Studio',
            description: `${kept.join(' ')} ${filler}`.slice(0, 4000),
          }),
          tracked('film look'),
          {
            others: kept.map((word) => ({
              ...tracked(word),
              latestPosition: 14,
            })),
          },
        ),
        'description',
      );
    };

    it.each([0, 1, 2, 6, 7, 20, SWAP_MAX_KEEPS])(
      'names all %i of them',
      (count) => {
        expect(swapKeeping(count)).toMatchObject({
          room: false,
          blockedBy: [],
          keeps: wordsOf(count),
        });
      },
    );

    it.each([SWAP_MAX_KEEPS + 1, 300])(
      'offers no swap when a step would have to name %i of them',
      (count) => {
        expect(swapKeeping(count).blockedBy).toEqual(['too-many-keeps']);
      },
    );
  });

  it('never blocks a field that has room for giving up no words', () => {
    const placement = inField(
      placementsOf(
        Store.APP_STORE,
        texts({ title: 'Studio', subtitle: 'Retouch' }),
        tracked('film look'),
        { others: [{ ...tracked('retouch'), latestPosition: 14 }] },
      ),
      'subtitle',
    );

    expect(placement).toMatchObject({ room: true, blockedBy: [] });
    expect(placement).not.toHaveProperty('keeps');
  });

  it('counts no free characters in a field already over its limit', () => {
    const placements = placementsOf(
      Store.APP_STORE,
      texts({
        title: 'Studio',
        subtitle: 'Retouch and share your art every single day',
      }),
      tracked('film look'),
    );

    expect(inField(placements, 'subtitle')).toMatchObject({
      needs: 10,
      free: 0,
      room: false,
      after: null,
    });
  });

  it.each([
    ['shortDescription', { summary: 'a'.repeat(107) }],
    ['description', { description: 'a'.repeat(4001) }],
  ] as const)(
    'Play: never swaps words in a translated %s over the limit',
    (field, translated) => {
      const placements = placementsOf(
        Store.GOOGLE_PLAY,
        texts({ title: 'Fokus Timer', ...translated }),
        tracked('pomodoro uhr'),
      );

      expect(inField(placements, field)).toMatchObject({
        room: false,
        free: 0,
        after: null,
        blockedBy: ['over-limit'],
      });
      expect(inField(placements, field)).not.toHaveProperty('keeps');
      expect(inField(placements, 'title')).toMatchObject({
        room: true,
        blockedBy: [],
      });
    },
  );

  it('keyword field additions count their commas', () => {
    const placements = placementsOf(
      Store.APP_STORE,
      texts({ title: 'Trek' }),
      tracked('trails'),
      { keywordField: ['maps', 'hiking'] },
    );

    expect(inField(placements, 'keywordField')).toMatchObject({
      words: 'trails',
      needs: 7,
      free: 89,
      room: true,
      after: 'maps,hiking,trails',
      blockedBy: [],
    });
  });

  it('a pre-existing error does not mask a new one', () => {
    const placements = placementsOf(
      Store.GOOGLE_PLAY,
      texts({ title: 'Secure Tunnel Private Browser Pro Max' }),
      tracked('free vpn'),
    );

    const title = inField(placements, 'title');
    expect(title.room).toBe(false);
    expect(title.blockedBy).toEqual(['policy-term']);
  });

  it('a placement that writes a policy term the field already holds is blocked', () => {
    const placements = placementsOf(
      Store.GOOGLE_PLAY,
      texts({
        title: 'Best Tools',
        summary: 'Fast private browsing for every trip you take',
        description: 'Browse safely on any network.',
      }),
      tracked('best vpn'),
    );

    expect(inField(placements, 'title').blockedBy).toEqual(['policy-term']);
    expect(inField(placements, 'description').blockedBy).toEqual([]);
  });

  it('a phrase in a spaceless script is covered where it is added', () => {
    const placements = placementsOf(
      Store.GOOGLE_PLAY,
      texts({ title: '旅行助手', summary: '出行好帮手' }),
      tracked('地图导航'),
    );

    expect(inField(placements, 'title')).toMatchObject({
      words: '地图导航',
      after: '旅行助手 地图导航',
      blockedBy: [],
    });
  });

  it('a placement that repeats a word is blocked by keyword stuffing', () => {
    const placements = placementsOf(
      Store.GOOGLE_PLAY,
      texts({ title: 'Shield', summary: 'Fast vpn for travel and home' }),
      tracked('secure vpn'),
    );

    expect(inField(placements, 'shortDescription').blockedBy).toEqual([
      'keyword-stuffing',
    ]);
    expect(inField(placements, 'title').blockedBy).toEqual([]);
  });
});

describe('keywordPlacements to strengthen a weak keyword', () => {
  it('strengthen: App Store words ignore the keyword field', () => {
    const placements = placementsOf(
      Store.APP_STORE,
      texts({ title: 'Photo Lab' }),
      tracked('photo editor'),
      { keywordField: ['photo', 'editor'], purpose: 'strengthen' },
    );

    expect(placements.map((placement) => placement.field)).toEqual([
      'title',
      'subtitle',
    ]);
    expect(inField(placements, 'subtitle').words).toBe('editor');
  });

  it('strengthen: App Store moves the words out of the keyword field', () => {
    const placements = placementsOf(
      Store.APP_STORE,
      texts({ title: 'Notably: Notes, Tasks, AI', subtitle: 'Write and plan' }),
      tracked('habit tracker'),
      { keywordField: ['habit', 'tracker', 'journal'], purpose: 'strengthen' },
    );

    expect(inField(placements, 'subtitle')).toMatchObject({
      words: 'habit tracker',
      room: true,
      blockedBy: [],
      removes: { field: 'keywordField', words: 'habit,tracker' },
    });
  });

  it('strengthen: App Store names only the content words of the phrase', () => {
    const placements = placementsOf(
      Store.APP_STORE,
      texts({ title: 'Notably', subtitle: 'Write and plan' }),
      tracked('to do list'),
      { keywordField: ['to do list'], purpose: 'strengthen' },
    );

    expect(inField(placements, 'subtitle')).toMatchObject({
      words: 'do list',
      blockedBy: [],
      removes: { field: 'keywordField', words: 'do,list' },
    });
  });

  it.each([
    ['kid s games', 'kid games'],
    ['photo editor app', 'photo editor'],
    ['learn the spanish', 'learn spanish'],
  ])(
    'strengthen: App Store leaves the free words of %s out',
    (keyword, words) => {
      const placements = placementsOf(
        Store.APP_STORE,
        texts({ title: 'Notably', subtitle: 'Write and plan' }),
        tracked(keyword),
        { keywordField: [keyword], purpose: 'strengthen' },
      );

      expect(inField(placements, 'title').words).toBe(words);
      expect(inField(placements, 'subtitle').words).toBe(words);
    },
  );

  it('strengthen: App Store counts another number form of a word as listed', () => {
    const placements = placementsOf(
      Store.APP_STORE,
      texts({ title: 'Snap Photos', subtitle: 'Write and plan' }),
      tracked('photo editor'),
      { keywordField: ['photo editor'], purpose: 'strengthen' },
    );

    expect(inField(placements, 'subtitle')).toMatchObject({
      words: 'editor',
      forms: { photo: 'photos' },
      blockedBy: [],
    });
  });

  it('strengthen: a move the keyword field does not hold removes nothing', () => {
    const placements = placementsOf(
      Store.APP_STORE,
      texts({ title: 'Notably', subtitle: 'Write and plan' }),
      tracked('habit tracker'),
      {
        keywordField: ['habit tracker diary', 'journal'],
        purpose: 'strengthen',
      },
    );

    expect(inField(placements, 'subtitle')).toHaveProperty('removes', {
      field: 'keywordField',
      words: 'habit,tracker',
    });
    expect(
      placementsOf(
        Store.APP_STORE,
        texts({ title: 'Notably', subtitle: 'Write and plan' }),
        tracked('photo editor'),
        { keywordField: ['journal'], purpose: 'strengthen' },
      ).every((placement) => !('removes' in placement)),
    ).toBe(true);
  });

  it('cover: a placement never removes words', () => {
    const placements = placementsOf(
      Store.APP_STORE,
      texts({ title: 'Notably' }),
      tracked('habit tracker'),
      { keywordField: ['habit', 'journal'] },
    );

    expect(placements.every((placement) => !('removes' in placement))).toBe(
      true,
    );
  });

  it('strengthen: Play policy terms leave no strong field', () => {
    const placements = placementsOf(
      Store.GOOGLE_PLAY,
      texts({
        title: 'Widget Box',
        summary: 'Home screen tools',
        description: 'Make the best widgets for your home screen.',
      }),
      tracked('best widgets'),
      { purpose: 'strengthen' },
    );

    expect(placements.map((placement) => placement.field)).toEqual([
      'title',
      'shortDescription',
    ]);
    expect(inField(placements, 'title').blockedBy).toEqual(['policy-term']);
    expect(inField(placements, 'shortDescription').blockedBy).toEqual([
      'policy-term',
    ]);
  });

  it('strengthen: a word the other strong field holds covers the keyword', () => {
    const placements = placementsOf(
      Store.APP_STORE,
      texts({ title: 'Photo Lab' }),
      tracked('photo editor'),
      { keywordField: ['photo editor'], purpose: 'strengthen' },
    );

    expect(inField(placements, 'subtitle')).toMatchObject({
      words: 'editor',
      blockedBy: [],
      room: true,
      removes: { field: 'keywordField', words: 'editor' },
    });
    expect(inField(placements, 'title')).toMatchObject({
      words: 'editor',
      blockedBy: [],
    });
  });

  it('strengthen: Google Play never reads split words as strong', () => {
    const keyword = tracked('photo editor');
    const audit = inputs(
      Store.GOOGLE_PLAY,
      texts({ title: 'Photo Lab Editor', summary: 'Home screen tools' }),
      { active: [keyword] },
    );
    const built = buildListingAudit(audit);

    expect(built.strongSplit.size).toBe(0);
    expect([...marketPlacements(audit, built, audit.active).keys()]).toEqual([
      keyword.keywordId,
    ]);
  });

  it('placementPurpose: nothing to strengthen once the strong fields hold every word', () => {
    const row = {
      keywordId: 'k',
      text: 'photo editor',
      bucket: null,
      uncovered: false,
      fields: [{ field: 'keywordField' as const, covered: true }],
    };

    expect(placementPurpose(row, Store.APP_STORE)).toBe('strengthen');
    expect(
      placementPurpose({ ...row, strongSplit: true }, Store.APP_STORE),
    ).toBeNull();
  });

  it('marketPlacements: leaves out a keyword the title and subtitle hold', () => {
    const keyword = tracked('photo editor');
    const placedFor = (subtitle: string) => {
      const view = texts({ title: 'Photo Lab', subtitle });
      const audit = inputs(Store.APP_STORE, view, {
        active: [keyword],
        sources: sourcesOf(
          view,
          [{ localization: 'en-US', phrases: ['photo editor'] }],
          ['en-US'],
        ),
      });
      return marketPlacements(audit, buildListingAudit(audit), audit.active);
    };

    expect([...placedFor('Editor tools').keys()]).toEqual([]);
    const placed = placedFor('Tools');
    expect([...placed.keys()]).toEqual([keyword.keywordId]);
    expect(
      placed.get(keyword.keywordId)?.map((placement) => placement.field),
    ).toEqual(['title', 'subtitle']);
  });

  it('strengthen: a whole phrase in a strong field is clean', () => {
    const placements = placementsOf(
      Store.GOOGLE_PLAY,
      texts({
        title: 'Widget Box',
        summary: 'Home screen tools',
        description: 'Clock widgets for your home screen.',
      }),
      tracked('clock widgets'),
      { purpose: 'strengthen' },
    );

    expect(inField(placements, 'title')).toMatchObject({
      after: 'Widget Box clock widgets',
      blockedBy: [],
    });
  });
});

describe('marketPlacements', () => {
  it('places only the uncovered keywords of the market', () => {
    const view = texts({ title: 'Photo Lab', summary: 'Edit pictures' });
    const covered = tracked('photo lab');
    const uncovered = tracked('collage maker');
    const elsewhere = tracked('collage maker', 'gb');
    const audit = inputs(Store.GOOGLE_PLAY, view, {
      active: [covered, uncovered, elsewhere],
    });

    const placements = marketPlacements(
      audit,
      buildListingAudit(audit),
      audit.active,
    );

    expect([...placements.keys()]).toEqual([uncovered.keywordId]);
  });

  it('places a keyword the listing covers only weakly in the strong fields', () => {
    const view = texts({
      title: 'Widget Box',
      summary: 'Home screen tools',
      description: 'Clock widgets for your home screen.',
    });
    const weak = tracked('clock widgets');
    const strong = tracked('widget box');
    const audit = inputs(Store.GOOGLE_PLAY, view, { active: [weak, strong] });

    const placements = marketPlacements(
      audit,
      buildListingAudit(audit),
      audit.active,
    );

    expect([...placements.keys()]).toEqual([weak.keywordId]);
    expect(
      placements.get(weak.keywordId)?.map((placement) => placement.field),
    ).toEqual(['title', 'shortDescription']);
  });

  describe('the other tracked keywords', () => {
    const listing = texts({
      title: 'Habit Diary',
      subtitle: 'Daily streaks',
      summary: 'Daily streaks',
      description: 'Build a routine.',
    });
    const placementsWith = (
      store: Store,
      keywords: readonly string[],
      competitorNames: readonly string[] = [],
    ) => {
      const audit = inputs(store, listing, {
        active: keywords.map((text) => tracked(text)),
        competitorNames,
        sources: sourcesOf(
          listing,
          [{ localization: 'en-US', phrases: ['routine'] }],
          ['en-US'],
        ),
      });
      return marketPlacements(audit, buildListingAudit(audit), audit.active);
    };

    const readsOf = (text: string, work: () => void): number => {
      const normalize = jest.spyOn(String.prototype, 'normalize');
      try {
        work();
        return normalize.mock.contexts.filter(
          (context) => String(context) === text,
        ).length;
      } finally {
        normalize.mockRestore();
      }
    };

    it.each([Store.APP_STORE, Store.GOOGLE_PLAY])(
      '%s: a longer list reads each keyword no more often',
      (store) => {
        const readsIn = (others: number): number =>
          readsOf('habit streaks', () =>
            placementsWith(store, [
              'habit streaks',
              ...Array.from({ length: others }, (_, index) => `goal ${index}`),
            ]),
          );

        expect(readsIn(5)).toBeGreaterThan(0);
        expect(readsIn(50)).toBe(readsIn(5));
      },
    );

    it('App Store: a longer list reads the description no more often', () => {
      const readsIn = (others: number): number =>
        readsOf('Build a routine.', () =>
          placementsWith(
            Store.APP_STORE,
            Array.from({ length: others }, (_, index) => `goal ${index}`),
          ),
        );

      expect(readsIn(5)).toBeGreaterThan(0);
      expect(readsIn(50)).toBe(readsIn(5));
    });

    it('App Store: a tracked competitor name may go into the keyword field', () => {
      const placements = placementsWith(
        Store.APP_STORE,
        ['moodnotes'],
        ['Moodnotes'],
      ).get('kw_moodnotes_us')!;

      expect(inField(placements, 'keywordField').blockedBy).toEqual([]);
    });

    it('Play: a phrase that repeats a title word may go into the short description', () => {
      const placements = placementsWith(Store.GOOGLE_PLAY, [
        'habit planner',
      ]).get('kw_habit planner_us')!;

      expect(inField(placements, 'shortDescription').blockedBy).toEqual([]);
    });
  });
});
