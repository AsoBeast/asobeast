import { sameWord } from '../scoring/plurals';
import { SerpLeader } from '../scoring/score-signals';
import { LEGAL_FORMS } from '../scoring/serp-flags';
import {
  BRAND_NAME_MAX_WORDS,
  containsName,
  contentWords,
  developerWordsOf,
  JOINED_NAME_MIN_CHARS,
  leaderBrandWordsOf,
  registeredWordsOf,
  spellsJoined,
  titleWordsOf,
} from './brand-words';
import { describedByOthers } from './descriptive-phrase';
import { latinSpellingOf } from './latin-spelling';
import {
  carriesKeyword,
  groupKey,
  holdsInARow,
  inFamily,
  isOwnLeader,
  leadsTitle,
  matchesEither,
  namesKeyword,
  OwnIdentity,
  packagedUnder,
  sameWords,
  sitedUnder,
  startsWith,
} from './leader-words';

export const LEADER_BRAND_RANKS = 3;
export const LEADER_IMITATOR_GROUPS = 1;
export const LEADER_FAMILY_MIN_CARRIERS = 3;
export const LEADER_FAMILY_LEAD_FACTOR = 2;
export const LEADER_PUBLISHER_RANKS = 4;
export const LEADER_PUBLISHER_MIN = 3;
export const LEADER_NAME_MIN_LEADERS = 5;
export const LEADER_NAMESAKE_GROUPS = 2;
export const UNWRITTEN_NAME_MIN_TITLES = 3;

const FAMILY_GROUP = Symbol('family');

type CarrierGroups = Map<symbol | string, SerpLeader[]>;

type Grouping = (
  carriers: readonly SerpLeader[],
  words: readonly string[],
) => CarrierGroups;

const groupedBy = (
  carriers: readonly SerpLeader[],
  keyOf: (leader: SerpLeader) => symbol | string,
): CarrierGroups => {
  const groups: CarrierGroups = new Map();
  for (const carrier of carriers) {
    const key = keyOf(carrier);
    groups.set(key, [...(groups.get(key) ?? []), carrier]);
  }
  return groups;
};

const byDeveloper: Grouping = (carriers) => groupedBy(carriers, groupKey);

const byFamily: Grouping = (carriers, words) => {
  const family = new Set(
    carriers.filter((leader) => inFamily(leader, words)).map(groupKey),
  );
  return groupedBy(carriers, (carrier) =>
    family.has(groupKey(carrier)) ? FAMILY_GROUP : groupKey(carrier),
  );
};

const nameSized = (words: readonly string[]): boolean =>
  words.length > 0 && words.length <= BRAND_NAME_MAX_WORDS;

export function namedByLeaders(
  words: readonly string[],
  leaders: readonly SerpLeader[],
  own: OwnIdentity,
): boolean {
  return nameSized(words) && WAYS.some((way) => way(words, leaders, own));
}

export function namedByOneDeveloper(
  words: readonly string[],
  leaders: readonly SerpLeader[],
  own: OwnIdentity,
): boolean {
  return nameSized(words) && namedByTitles(words, leaders, own, byDeveloper);
}

function namedByTitles(
  words: readonly string[],
  leaders: readonly SerpLeader[],
  own: OwnIdentity,
  grouping: Grouping = byFamily,
): boolean {
  const rivals = leaders.filter((leader) => !isOwnLeader(leader, own));
  const named = leaders
    .slice(0, LEADER_BRAND_RANKS)
    .some((leader) => rivals.includes(leader) && namesKeyword(leader, words));
  if (!named) return false;
  return rivalsAlone(words, leaders, rivals, grouping);
}

function rivalsAlone(
  words: readonly string[],
  leaders: readonly SerpLeader[],
  rivals: readonly SerpLeader[],
  grouping: Grouping = byFamily,
): boolean {
  const ownCarries = leaders.some(
    (leader) => !rivals.includes(leader) && carriesKeyword(leader, words),
  );
  if (ownCarries) return false;
  const carriers = rivals.filter((leader) => carriesKeyword(leader, words));
  const [carrier] = carriers;
  if (
    carriers.length === 1 &&
    describedByOthers(words, rivals, groupKey(carrier))
  ) {
    return false;
  }
  return oneBrand(
    grouping(carriers, words),
    carriers,
    rivals.indexOf(carriers[0]),
    words,
  );
}

const spellingsOf = (words: readonly string[]): readonly string[][] => {
  const latin = words.map((word) => latinSpellingOf(word) ?? word);
  return sameWords(latin, words) ? [[...words]] : [[...words], latin];
};

const isExactName = (leader: SerpLeader, words: readonly string[]) => {
  const name = leaderBrandWordsOf(leader.title);
  return spellingsOf(words).some((spelling) => sameWords(name, spelling));
};

export const namesInAnyForm = (
  leader: SerpLeader,
  words: readonly string[],
) => {
  const name = leaderBrandWordsOf(leader.title);
  return spellingsOf(words).some(
    (spelling) =>
      (name.length === spelling.length &&
        name.every((word, index) => sameWord(word, spelling[index]))) ||
      spellsJoined(spelling, name),
  );
};

export const publishesUnderWord = (
  leader: SerpLeader,
  words: readonly string[],
) =>
  startsWith(developerWordsOf(leader.developer), words) &&
  holdsInARow(titleWordsOf(leader.title), words);

export function keepsToItself(
  leader: SerpLeader,
  name: readonly string[],
  leaders: readonly SerpLeader[],
  own: OwnIdentity,
): boolean {
  const others = leaders.filter(
    (other) =>
      !isOwnLeader(other, own) &&
      groupKey(other) !== groupKey(leader) &&
      carriesKeyword(other, name),
  );
  return new Set(others.map(groupKey)).size <= LEADER_IMITATOR_GROUPS;
}

const keepsPackageName = (
  leader: SerpLeader,
  words: readonly string[],
  leaders: readonly SerpLeader[],
): boolean => {
  const word = words.join('');
  return (
    packagedUnder(leader, word) &&
    !leaders.some(
      (other) =>
        groupKey(other) !== groupKey(leader) &&
        (carriesKeyword(other, words) || packagedUnder(other, word)),
    )
  );
};

const keepsSiteName = (
  leader: SerpLeader,
  words: readonly string[],
  leaders: readonly SerpLeader[],
  own: OwnIdentity,
): boolean =>
  sitedUnder(leader, words.join('')) &&
  keepsToItself(leader, words, leaders, own);

export function sharesLeaderName(
  words: readonly string[],
  leaders: readonly SerpLeader[],
  own: OwnIdentity,
): boolean {
  return (
    words.length === 1 &&
    !containsName(own.listingWords ?? [], words) &&
    leaders
      .slice(0, LEADER_BRAND_RANKS)
      .some(
        (leader) =>
          !isOwnLeader(leader, own) &&
          (namesInAnyForm(leader, words) ||
            publishesUnderWord(leader, words) ||
            keepsPackageName(leader, words, leaders) ||
            keepsSiteName(leader, words, leaders, own)),
      )
  );
}

const imitates = (leader: SerpLeader, words: readonly string[]) =>
  leadsTitle(leader, words) && !namesInAnyForm(leader, words);

function oneBrand(
  groups: CarrierGroups,
  carriers: readonly SerpLeader[],
  bestRank: number,
  words: readonly string[],
): boolean {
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
  return imitated || [...groups.values()].some(leads);
}

export function namedByOwnLeaders(
  words: readonly string[],
  leaders: readonly SerpLeader[],
  own: OwnIdentity,
): boolean {
  if (!nameSized(words)) return false;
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
  const byGroup = groupedBy(
    leaders
      .slice(0, LEADER_PUBLISHER_RANKS)
      .filter((leader) => !isOwnLeader(leader, own)),
    groupKey,
  );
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

function keepsOwnName(
  leader: SerpLeader,
  name: readonly string[],
  leaders: readonly SerpLeader[],
  own: OwnIdentity,
): boolean {
  const others = leaders.filter(
    (other) => groupKey(other) !== groupKey(leader),
  );
  const claimed = others.some((other) =>
    isOwnLeader(other, own)
      ? carriesKeyword(other, name)
      : leadsTitle(other, name),
  );
  const carrierGroups = new Set(
    others
      .filter(
        (other) => !isOwnLeader(other, own) && carriesKeyword(other, name),
      )
      .map(groupKey),
  );
  return !claimed && carrierGroups.size <= LEADER_IMITATOR_GROUPS;
}

function holdsRivalName(
  words: readonly string[],
  leaders: readonly SerpLeader[],
  own: OwnIdentity,
): boolean {
  return leaders.some((leader) => {
    if (isOwnLeader(leader, own)) return false;
    const name = leaderBrandWordsOf(leader.title);
    return (
      name.length > 0 &&
      name.length < words.length &&
      holdsInARow(words, name) &&
      startsWith(developerWordsOf(leader.developer), name) &&
      keepsOwnName(leader, name, leaders, own)
    );
  });
}

const COMPANY_WORDS: ReadonlySet<string> = new Set([
  'group',
  'interactive',
  'media',
  'software',
  'team',
  'technologies',
  'technology',
]);

const isPublishedBy = (
  leader: SerpLeader,
  words: readonly string[],
): boolean => {
  const registered = registeredWordsOf(leader.developer);
  const rest = registered.slice(words.length);
  return (
    sameWords(registered.slice(0, words.length), words) &&
    rest.every((word) => LEGAL_FORMS.has(word) || COMPANY_WORDS.has(word)) &&
    (rest.length === 0 || rest.some((word) => LEGAL_FORMS.has(word)))
  );
};

const CAMEL_HEAD = /^[\p{L}\p{M}]*?\p{Ll}\p{M}*(?=\p{Lu})/u;

const opensCamelCase = (title: string, name: string): boolean =>
  name.length >= JOINED_NAME_MIN_CHARS &&
  contentWords(CAMEL_HEAD.exec(title.trim())?.[0] ?? '').join('') === name;

const opensTitle = (leader: SerpLeader, words: readonly string[]): boolean =>
  leadsTitle(leader, words) || opensCamelCase(leader.title, words.join(''));

function keepsPublishedName(
  publisher: SerpLeader,
  words: readonly string[],
  leaders: readonly SerpLeader[],
  own: OwnIdentity,
): boolean {
  const namesakes = leaders.filter(
    (leader) =>
      groupKey(leader) !== groupKey(publisher) && carriesKeyword(leader, words),
  );
  return (
    !namesakes.some((leader) => isOwnLeader(leader, own)) &&
    new Set(namesakes.map(groupKey)).size <= LEADER_NAMESAKE_GROUPS
  );
}

const publishedUnderTheName: LeaderWay = (words, leaders, own) =>
  !containsName(own.listingWords ?? [], words) &&
  leaders
    .slice(0, LEADER_BRAND_RANKS)
    .some(
      (leader) =>
        !isOwnLeader(leader, own) &&
        opensTitle(leader, words) &&
        isPublishedBy(leader, words) &&
        keepsPublishedName(leader, words, leaders, own),
    );

const LATIN_LETTER = /\p{Script=Latin}/u;

const publisherWordOf = (leader: SerpLeader): string | undefined =>
  developerWordsOf(leader.developer)[0];

const namesItsPublisher = (leader: SerpLeader): boolean => {
  const publisher = publisherWordOf(leader);
  return (
    publisher !== undefined && holdsWord(titleWordsOf(leader.title), publisher)
  );
};

const sameHouse = (first: SerpLeader, leader: SerpLeader): boolean =>
  startsWith(
    developerWordsOf(leader.developer),
    developerWordsOf(first.developer),
  ) ||
  (publisherWordOf(leader) === publisherWordOf(first) &&
    namesItsPublisher(first) &&
    namesItsPublisher(leader));

function answeredByOnePublisher(
  words: readonly string[],
  leaders: readonly SerpLeader[],
  own: OwnIdentity,
): boolean {
  const [first, second] = leaders;
  if (!first || !second || words.some((word) => LATIN_LETTER.test(word))) {
    return false;
  }
  const publisher = publisherWordOf(first);
  const titles = leaders.filter(
    (leader) => !isOwnLeader(leader, own) && sameHouse(first, leader),
  );
  return (
    publisher !== undefined &&
    titles.includes(first) &&
    titles.includes(second) &&
    titles.length >= UNWRITTEN_NAME_MIN_TITLES &&
    !leaders.some((leader) =>
      words.some((word) => holdsWord(titleWordsOf(leader.title), word)),
    )
  );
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
  holdsRivalName,
  publishedUnderTheName,
  answeredByOnePublisher,
];
