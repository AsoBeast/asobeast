import { Store } from '@prisma/client';
import { ListingCase } from './listing-case.fixture';

const STORES = [Store.APP_STORE, Store.GOOGLE_PLAY] as const;
const FULLNESS = ['empty', 'one-short', 'full'] as const;
const PHRASES = {
  plain: 'night sky',
  'policy-term': 'free star map',
  'generic-word': 'star app',
  'own-brand': 'lumen stars',
  'title-overlap': 'astronomy guide',
  '31-characters': 'observatory planetarium nightly',
  '81-characters':
    'constellations finder with celestial charts for amateur observers at home tonight',
  cjk: '写真 編集',
  'pushed-free-words': 'the star maps app',
} as const;
const PUSHED_PHRASE: string = PHRASES['pushed-free-words'];
const PUSHED_POSITION = 15;
const COUNTS = ['one', 'two'] as const;
const LOCALIZATIONS = ['one-localization', 'two-localizations'] as const;
const HOLDS = ['steady', 'volatile'] as const;

type Fullness = (typeof FULLNESS)[number];

const APP_NAME = 'Lumen';
const TITLE = 'Lumen Astronomy';
const COMPETING_PHRASE = 'moon phase';
const SECOND_LOCALIZATION_PHRASE = 'cielo nocturno';
const FILLER_WORDS = [
  'calm',
  'glow',
  'orbit',
  'comet',
  'dusk',
  'lunar',
  'tide',
  'ember',
  'quiet',
  'drift',
  'north',
  'pine',
  'spark',
  'haze',
  'vale',
  'crest',
  'bloom',
  'frost',
  'meadow',
  'harbor',
  'cobalt',
  'zenith',
  'aurora',
  'nebula',
  'solace',
  'violet',
] as const;

const STORE_SLUG: Record<Store, string> = {
  APP_STORE: 'app-store',
  GOOGLE_PLAY: 'google-play',
};

export function filler(length: number, separator: string): string {
  let text = '';
  for (const word of FILLER_WORDS) {
    const next = text.length === 0 ? word : `${text}${separator}${word}`;
    if (next.length > length) {
      const room = length - text.length - separator.length;
      return room > 0 ? `${text}${separator}${word.slice(0, room)}` : text;
    }
    text = next;
  }
  return text;
}

const filled = (fullness: Fullness, limit: number): number =>
  fullness === 'empty' ? 0 : fullness === 'one-short' ? limit - 1 : limit;

const titleOf = (store: Store, fullness: Fullness): string => {
  if (store === Store.APP_STORE || fullness === 'empty') return TITLE;
  const rest = filled(fullness, 30) - TITLE.length - 1;
  return `${TITLE} ${filler(rest, ' ')}`;
};

const keywordFieldOf = (fullness: Fullness, phrase: string): string => {
  if (phrase !== PUSHED_PHRASE) return filler(filled(fullness, 100), ',');
  const held = phrase.replaceAll(' ', ',');
  const rest = filled(fullness, 100) - held.length - 1;
  return rest > 0 ? `${held},${filler(rest, ',')}` : held;
};

const fieldsOf = (
  store: Store,
  fullness: Fullness,
  phrase: string,
): Pick<
  ListingCase,
  'title' | 'subtitle' | 'shortDescription' | 'keywordField'
> =>
  store === Store.APP_STORE
    ? {
        title: titleOf(store, fullness),
        subtitle: filler(filled(fullness, 30), ' '),
        keywordField: keywordFieldOf(fullness, phrase),
      }
    : {
        title: titleOf(store, fullness),
        shortDescription: filler(filled(fullness, 80), ' '),
      };

export interface MatrixCase {
  name: string;
  listing: ListingCase;
}

export function listingMatrix(): MatrixCase[] {
  return STORES.flatMap((store) =>
    FULLNESS.flatMap((fullness) =>
      Object.entries(PHRASES).flatMap(([phraseName, phrase]) =>
        COUNTS.flatMap((count) =>
          LOCALIZATIONS.filter(
            (localizations) =>
              store === Store.APP_STORE || localizations === 'one-localization',
          ).flatMap((localizations) =>
            HOLDS.map((hold) => {
              const twoLocalizations = localizations === 'two-localizations';
              const phrases = [
                phrase,
                ...(count === 'two' ? [COMPETING_PHRASE] : []),
              ];
              return {
                name: [
                  STORE_SLUG[store],
                  fullness,
                  phraseName,
                  count,
                  localizations,
                  hold,
                ].join('/'),
                listing: {
                  store,
                  country: 'us',
                  appName: APP_NAME,
                  ...fieldsOf(store, fullness, phrase),
                  description: 'Lumen Astronomy maps the night for you.',
                  keywords: [
                    ...phrases,
                    ...(twoLocalizations ? [SECOND_LOCALIZATION_PHRASE] : []),
                  ].map((text) =>
                    text === PUSHED_PHRASE && store === Store.APP_STORE
                      ? { text, position: PUSHED_POSITION, daysInBand: 7 }
                      : { text },
                  ),
                  ...(twoLocalizations
                    ? {
                        localized: {
                          localization: 'es-MX',
                          title: 'Lumen Astronomía',
                          subtitle: 'Cielo nocturno y estrellas',
                        },
                      }
                    : {}),
                  ...(hold === 'volatile' ? { volatileKeywords: phrases } : {}),
                },
              };
            }),
          ),
        ),
      ),
    ),
  );
}
