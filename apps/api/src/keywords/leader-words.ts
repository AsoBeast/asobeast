import { isUnsegmented } from '@asobeast/shared';
import { sameWord } from '../scoring/plurals';
import { SerpLeader } from '../scoring/score-signals';
import { websiteHostOf } from '../scoring/website-host';
import {
  developerWordsOf,
  holdsJoined,
  JOINED_NAME_MIN_CHARS,
  leaderBrandWordsOf,
  spellsJoined,
  titleWordsOf,
  wordMatches,
} from './brand-words';
import { latinSpellingOf } from './latin-spelling';

export interface OwnIdentity {
  appIds: readonly string[];
  developerWords: readonly string[];
  listingWords?: readonly string[];
}

export const sameWords = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length &&
  left.every((word, index) => word === right[index]);

type WordTest = (leaderWord: string, word: string) => boolean;

const eitherSpelling =
  (test: WordTest): WordTest =>
  (leaderWord, word) => {
    const latin = latinSpellingOf(word);
    return (
      test(leaderWord, word) || (latin !== null && test(leaderWord, latin))
    );
  };

export const matchesEither = eitherSpelling(wordMatches);

const opensWith: WordTest = eitherSpelling((leaderWord, word) =>
  isUnsegmented(word)
    ? leaderWord.startsWith(word)
    : sameWord(leaderWord, word),
);

export const startsWith = (
  leaderWords: readonly string[],
  words: readonly string[],
  matches: WordTest = matchesEither,
): boolean =>
  words.length <= leaderWords.length &&
  words.every((word, index) => matches(leaderWords[index], word));

const leadsWith = (
  leaderWords: readonly string[],
  words: readonly string[],
): boolean =>
  startsWith(leaderWords, words, opensWith) ||
  leaderWords.some((_, index) =>
    spellsJoined(words, leaderWords.slice(0, index + 1)),
  );

export const holdsInARow = (
  haystack: readonly string[],
  words: readonly string[],
): boolean =>
  haystack.some((_, start) => startsWith(haystack.slice(start), words));

export const holdsInDeveloper = (
  leader: SerpLeader,
  words: readonly string[],
): boolean => holdsInARow(developerWordsOf(leader.developer), words);

const carriesInDeveloper = (
  leader: SerpLeader,
  words: readonly string[],
): boolean =>
  holdsInDeveloper(leader, words) ||
  holdsJoined(developerWordsOf(leader.developer), words);

export const leadsTitle = (
  leader: SerpLeader,
  words: readonly string[],
): boolean => leadsWith(leaderBrandWordsOf(leader.title), words);

export const isDeveloperName = (
  leader: SerpLeader,
  words: readonly string[],
): boolean => {
  const developerWords = developerWordsOf(leader.developer);
  return (
    sameWords(developerWords, words) || spellsJoined(words, developerWords)
  );
};

export const opensWithPublisher = (
  leader: SerpLeader,
  words: readonly string[],
): boolean => {
  const developerWords = developerWordsOf(leader.developer);
  return developerWords.length > 0 && startsWith(words, developerWords);
};

export const PACKAGE_PUBLISHER_SEGMENTS = 2;

const writesPublisher = (leader: SerpLeader, segment: string): boolean =>
  developerWordsOf(leader.developer).some(
    (word) => word.length >= JOINED_NAME_MIN_CHARS && segment.includes(word),
  );

export const publishesAs = (
  leader: SerpLeader,
  words: readonly string[],
): boolean => {
  const joined = words.join('');
  const packageName = (leader.storeAppId ?? '').toLowerCase();
  return (
    joined.length >= JOINED_NAME_MIN_CHARS &&
    packageName.includes('.') &&
    packageName
      .split('.')
      .slice(0, PACKAGE_PUBLISHER_SEGMENTS)
      .includes(joined) &&
    writesPublisher(leader, joined)
  );
};

const publisherSegmentOf = (leader: SerpLeader): string | undefined =>
  (leader.storeAppId ?? '').toLowerCase().split('.')[
    PACKAGE_PUBLISHER_SEGMENTS - 1
  ];

export const packagedUnder = (leader: SerpLeader, word: string): boolean =>
  word.length >= JOINED_NAME_MIN_CHARS && publisherSegmentOf(leader) === word;

const SECOND_LEVEL_LABELS: ReadonlySet<string> = new Set([
  'ac',
  'asso',
  'co',
  'com',
  'edu',
  'gob',
  'gov',
  'info',
  'ltd',
  'me',
  'ne',
  'net',
  'nom',
  'or',
  'org',
]);

const COUNTRY_ENDING_CHARS = 2;

const SHARED_HOSTS: ReadonlySet<string> = new Set(['pages.dev', 'web.app']);

const endsInTwoLabels = (label: string, ending: string): boolean =>
  SHARED_HOSTS.has(`${label}.${ending}`) ||
  (ending.length === COUNTRY_ENDING_CHARS && SECOND_LEVEL_LABELS.has(label));

const siteNameOf = (leader: SerpLeader): string | undefined => {
  const [ending = '', label = '', ...before] = (
    websiteHostOf(leader.website) ?? ''
  )
    .split('.')
    .reverse();
  const domain = endsInTwoLabels(label, ending) ? (before[0] ?? '') : label;
  const name = domain.replaceAll('-', '');
  return name.length >= JOINED_NAME_MIN_CHARS ? name : undefined;
};

export const sitedUnder = (leader: SerpLeader, word: string): boolean =>
  siteNameOf(leader) === word;

export const packageHolds = (
  leader: SerpLeader,
  words: readonly string[],
): boolean =>
  words.join('').length >= JOINED_NAME_MIN_CHARS &&
  (leader.storeAppId ?? '').toLowerCase().split('.').includes(words.join(''));

export const namesKeyword = (
  leader: SerpLeader,
  words: readonly string[],
): boolean =>
  leadsTitle(leader, words) ||
  isDeveloperName(leader, words) ||
  publishesAs(leader, words);

export const inFamily = (
  leader: SerpLeader,
  words: readonly string[],
): boolean => holdsInDeveloper(leader, words) && leadsTitle(leader, words);

export const carriesKeyword = (
  leader: SerpLeader,
  words: readonly string[],
): boolean => {
  const titleWords = titleWordsOf(leader.title);
  return (
    holdsInARow(titleWords, words) ||
    holdsJoined(titleWords, words) ||
    carriesInDeveloper(leader, words) ||
    publishesAs(leader, words)
  );
};

export const groupKey = (leader: SerpLeader): string =>
  developerWordsOf(leader.developer).join(' ') ||
  leader.storeAppId ||
  leader.title;

export function isOwnLeader(leader: SerpLeader, own: OwnIdentity): boolean {
  if (leader.storeAppId !== null && own.appIds.includes(leader.storeAppId)) {
    return true;
  }
  const developerWords = developerWordsOf(leader.developer);
  return (
    developerWords.length > 0 && sameWords(developerWords, own.developerWords)
  );
}
