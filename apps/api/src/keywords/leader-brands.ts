import { isUnsegmented } from '@asobeast/shared';
import { sameWord } from '../scoring/plurals';
import { SerpLeader } from '../scoring/score-signals';
import {
  BRAND_NAME_MAX_WORDS,
  titleWordsOf,
  developerWordsOf,
  holdsJoined,
  leaderBrandWordsOf,
  spellsJoined,
  wordMatches,
} from './brand-words';
import { latinSpellingOf } from './latin-spelling';

export const LEADER_BRAND_RANKS = 3;
export const LEADER_IMITATOR_GROUPS = 1;
export const LEADER_FAMILY_MIN_CARRIERS = 3;
export const LEADER_FAMILY_LEAD_FACTOR = 2;
export const LEADER_PUBLISHER_RANKS = 4;
export const LEADER_PUBLISHER_MIN = 3;
export const LEADER_NAME_MIN_LEADERS = 5;

export interface OwnIdentity {
  appIds: readonly string[];
  developerWords: readonly string[];
}

const sameWords = (left: readonly string[], right: readonly string[]) =>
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

const matchesEither = eitherSpelling(wordMatches);

const opensWith: WordTest = eitherSpelling((leaderWord, word) =>
  isUnsegmented(word)
    ? leaderWord.startsWith(word)
    : sameWord(leaderWord, word),
);

const startsWith = (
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

const holdsInARow = (
  haystack: readonly string[],
  words: readonly string[],
): boolean =>
  haystack.some((_, start) => startsWith(haystack.slice(start), words));

const holdsInDeveloper = (
  leader: SerpLeader,
  words: readonly string[],
): boolean => holdsInARow(developerWordsOf(leader.developer), words);

const carriesInDeveloper = (
  leader: SerpLeader,
  words: readonly string[],
): boolean =>
  holdsInDeveloper(leader, words) ||
  holdsJoined(developerWordsOf(leader.developer), words);

const leadsTitle = (leader: SerpLeader, words: readonly string[]): boolean =>
  leadsWith(leaderBrandWordsOf(leader.title), words);

const isDeveloperName = (
  leader: SerpLeader,
  words: readonly string[],
): boolean => {
  const developerWords = developerWordsOf(leader.developer);
  return (
    sameWords(developerWords, words) || spellsJoined(words, developerWords)
  );
};

const namesKeyword = (leader: SerpLeader, words: readonly string[]): boolean =>
  leadsTitle(leader, words) || isDeveloperName(leader, words);

const inFamily = (leader: SerpLeader, words: readonly string[]): boolean =>
  holdsInDeveloper(leader, words) && leadsTitle(leader, words);

const carriesKeyword = (
  leader: SerpLeader,
  words: readonly string[],
): boolean => {
  const titleWords = titleWordsOf(leader.title);
  return (
    holdsInARow(titleWords, words) ||
    holdsJoined(titleWords, words) ||
    carriesInDeveloper(leader, words)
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
  return WAYS.some((way) => way(words, leaders, own));
}

function namedByTitles(
  words: readonly string[],
  leaders: readonly SerpLeader[],
  own: OwnIdentity,
): boolean {
  const rivals = leaders.filter((leader) => !isOwnLeader(leader, own));
  const named = leaders
    .slice(0, LEADER_BRAND_RANKS)
    .some((leader) => rivals.includes(leader) && namesKeyword(leader, words));
  if (!named) return false;
  return rivalsAlone(words, leaders, rivals);
}

function rivalsAlone(
  words: readonly string[],
  leaders: readonly SerpLeader[],
  rivals: readonly SerpLeader[],
): boolean {
  const ownCarries = leaders.some(
    (leader) => !rivals.includes(leader) && carriesKeyword(leader, words),
  );
  if (ownCarries) return false;
  const carriers = rivals.filter((leader) => carriesKeyword(leader, words));
  return oneBrand(carriers, rivals.indexOf(carriers[0]), words);
}

const FAMILY_GROUP = Symbol('family');

function carrierGroups(
  carriers: readonly SerpLeader[],
  words: readonly string[],
): Map<symbol | string, SerpLeader[]> {
  const family = new Set(
    carriers.filter((leader) => inFamily(leader, words)).map(groupKey),
  );
  const groups = new Map<symbol | string, SerpLeader[]>();
  for (const carrier of carriers) {
    const key = groupKey(carrier);
    const group = family.has(key) ? FAMILY_GROUP : key;
    groups.set(group, [...(groups.get(group) ?? []), carrier]);
  }
  return groups;
}

const spellingsOf = (words: readonly string[]): readonly string[][] => {
  const latin = words.map((word) => latinSpellingOf(word) ?? word);
  return sameWords(latin, words) ? [[...words]] : [[...words], latin];
};

const isExactName = (leader: SerpLeader, words: readonly string[]) => {
  const name = leaderBrandWordsOf(leader.title);
  return spellingsOf(words).some((spelling) => sameWords(name, spelling));
};

const namesInAnyForm = (leader: SerpLeader, words: readonly string[]) => {
  const name = leaderBrandWordsOf(leader.title);
  return spellingsOf(words).some(
    (spelling) =>
      (name.length === spelling.length &&
        name.every((word, index) => sameWord(word, spelling[index]))) ||
      spellsJoined(spelling, name),
  );
};

const imitates = (leader: SerpLeader, words: readonly string[]) =>
  leadsTitle(leader, words) && !namesInAnyForm(leader, words);

function oneBrand(
  carriers: readonly SerpLeader[],
  bestRank: number,
  words: readonly string[],
): boolean {
  const groups = carrierGroups(carriers, words);
  const [bestGroup = [], ...others] = groups.values();
  if (bestGroup.length === 0) return false;
  if (others.length === 0) return true;
  const otherCarriers = others.flat();
  const imitated =
    bestRank === 0 &&
    isExactName(carriers[0], words) &&
    others.length <= LEADER_IMITATOR_GROUPS &&
    otherCarriers.every((leader) => imitates(leader, words));
  const leads = (group: readonly SerpLeader[]) =>
    group.length >= LEADER_FAMILY_MIN_CARRIERS &&
    group.length >=
      LEADER_FAMILY_LEAD_FACTOR * (carriers.length - group.length);
  const dominant = leads(bestGroup) || leads(groups.get(FAMILY_GROUP) ?? []);
  return imitated || dominant;
}

export function namedByOwnLeaders(
  words: readonly string[],
  leaders: readonly SerpLeader[],
  own: OwnIdentity,
): boolean {
  if (words.length === 0 || words.length > BRAND_NAME_MAX_WORDS) return false;
  const ownLeads = leaders
    .slice(0, LEADER_BRAND_RANKS)
    .some((leader) => isOwnLeader(leader, own) && leadsTitle(leader, words));
  return (
    ownLeads &&
    !leaders.some(
      (leader) => !isOwnLeader(leader, own) && carriesKeyword(leader, words),
    )
  );
}

const holdsWord = (candidates: readonly string[], word: string): boolean =>
  candidates.some((candidate) => matchesEither(candidate, word));

function leadingPublisher(
  leaders: readonly SerpLeader[],
  own: OwnIdentity,
): SerpLeader[] {
  const byGroup = new Map<string, SerpLeader[]>();
  for (const leader of leaders.slice(0, LEADER_PUBLISHER_RANKS)) {
    if (isOwnLeader(leader, own)) continue;
    const key = groupKey(leader);
    byGroup.set(key, [...(byGroup.get(key) ?? []), leader]);
  }
  return (
    [...byGroup.values()].find(
      (titles) => titles.length >= LEADER_PUBLISHER_MIN,
    ) ?? []
  );
}

function publisherOwns(
  words: readonly string[],
  leaders: readonly SerpLeader[],
  own: OwnIdentity,
): boolean {
  const titles = leadingPublisher(leaders, own);
  if (titles.length === 0) return false;
  const publisher = groupKey(titles[0]);
  const developerWords = developerWordsOf(titles[0].developer);
  const otherTitles = leaders
    .filter((leader) => groupKey(leader) !== publisher)
    .map((leader) => titleWordsOf(leader.title));
  return words.some(
    (word) =>
      holdsWord(developerWords, word) &&
      titles.some((title) =>
        holdsWord(leaderBrandWordsOf(title.title), word),
      ) &&
      !otherTitles.some((titleWords) => holdsWord(titleWords, word)),
  );
}

function holdsFirstLeaderName(
  words: readonly string[],
  leaders: readonly SerpLeader[],
  own: OwnIdentity,
): boolean {
  const rivals = leaders.filter((leader) => !isOwnLeader(leader, own));
  if (rivals.length < LEADER_NAME_MIN_LEADERS) return false;
  const name = leaderBrandWordsOf(rivals[0].title);
  if (name.length === 0 || name.length >= words.length) return false;
  return holdsInARow(words, name) && rivalsAlone(name, leaders, rivals);
}

type LeaderWay = (
  words: readonly string[],
  leaders: readonly SerpLeader[],
  own: OwnIdentity,
) => boolean;

const WAYS: readonly LeaderWay[] = [
  namedByTitles,
  publisherOwns,
  holdsFirstLeaderName,
];
