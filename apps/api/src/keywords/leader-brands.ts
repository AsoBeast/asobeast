import { isUnsegmented } from '@asobeast/shared';
import { sameWord } from '../scoring/plurals';
import { SerpLeader } from '../scoring/score-signals';
import {
  BRAND_NAME_MAX_WORDS,
  contentWords,
  developerWordsOf,
  leaderBrandWordsOf,
  runsOf,
  spellsJoined,
  wordMatches,
} from './brand-words';

export const LEADER_BRAND_RANKS = 3;

export interface OwnIdentity {
  appIds: readonly string[];
  developerWords: readonly string[];
}

const sameWords = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length &&
  left.every((word, index) => word === right[index]);

type WordTest = (leaderWord: string, word: string) => boolean;

const opensWith: WordTest = (leaderWord, word) =>
  isUnsegmented(word)
    ? leaderWord.startsWith(word)
    : sameWord(leaderWord, word);

const startsWith = (
  leaderWords: readonly string[],
  words: readonly string[],
  matches: WordTest = wordMatches,
): boolean =>
  words.length <= leaderWords.length &&
  words.every((word, index) => matches(leaderWords[index], word));

const spelledJoinedIn = (
  haystack: readonly string[],
  words: readonly string[],
): boolean => runsOf(haystack).some((run) => spellsJoined(words, run));

const leadsWith = (
  leaderWords: readonly string[],
  words: readonly string[],
): boolean =>
  startsWith(leaderWords, words, opensWith) ||
  leaderWords.some((_, index) =>
    spellsJoined(words, leaderWords.slice(0, index + 1)),
  );

const holdsInARow = (
  haystack: readonly string[],
  words: readonly string[],
): boolean =>
  haystack.some((_, start) => startsWith(haystack.slice(start), words));

const holdsInDeveloper = (
  leader: SerpLeader,
  words: readonly string[],
): boolean => holdsInARow(developerWordsOf(leader.developer), words);

const namesKeyword = (leader: SerpLeader, words: readonly string[]): boolean =>
  leadsWith(leaderBrandWordsOf(leader.title), words) ||
  startsWith(developerWordsOf(leader.developer), words, opensWith);

const carriesKeyword = (
  leader: SerpLeader,
  words: readonly string[],
): boolean => {
  const titleWords = contentWords(leader.title);
  return (
    holdsInARow(titleWords, words) ||
    spelledJoinedIn(titleWords, words) ||
    holdsInDeveloper(leader, words)
  );
};

const groupKey = (leader: SerpLeader): string =>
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

export function namedByLeaders(
  words: readonly string[],
  leaders: readonly SerpLeader[],
  own: OwnIdentity,
): boolean {
  if (words.length === 0 || words.length > BRAND_NAME_MAX_WORDS) return false;
  const rivals = leaders.filter((leader) => !isOwnLeader(leader, own));
  const named = leaders
    .slice(0, LEADER_BRAND_RANKS)
    .some((leader) => rivals.includes(leader) && namesKeyword(leader, words));
  if (!named) return false;
  const carriers = rivals.filter((leader) => carriesKeyword(leader, words));
  const family = carriers.some((leader) => holdsInDeveloper(leader, words));
  const others = new Set(
    carriers.filter((leader) => !holdsInDeveloper(leader, words)).map(groupKey),
  );
  return others.size + Number(family) === 1;
}
