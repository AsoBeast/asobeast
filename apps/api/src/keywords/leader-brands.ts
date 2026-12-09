import { SerpLeader } from '../scoring/score-signals';
import {
  BRAND_NAME_MAX_WORDS,
  developerWordsOf,
  leaderBrandWordsOf,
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

const startsWith = (
  leaderWords: readonly string[],
  words: readonly string[],
): boolean =>
  words.length <= leaderWords.length &&
  words.every((word, index) => wordMatches(leaderWords[index], word));

const leadsWith = (
  leaderWords: readonly string[],
  words: readonly string[],
): boolean =>
  startsWith(leaderWords, words) ||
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
  holdsInDeveloper(leader, words);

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
  const naming = leaders
    .slice(0, LEADER_BRAND_RANKS)
    .filter(
      (leader) => !isOwnLeader(leader, own) && namesKeyword(leader, words),
    );
  const family = naming.some((leader) => holdsInDeveloper(leader, words));
  const others = new Set(
    naming.filter((leader) => !holdsInDeveloper(leader, words)).map(groupKey),
  );
  return naming.length > 0 && others.size + Number(family) === 1;
}
