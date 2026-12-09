import { KeywordClass, SerpFlag } from '@asobeast/shared';
import { SerpLeader } from '../scoring/score-signals';
import {
  BrandName,
  brandNameOf,
  contentWords,
  developerNameOf,
  developerWordsOf,
  spellsJoined,
  wordMatches,
} from './brand-words';
import { isOwnLeader, namedByLeaders, OwnIdentity } from './leader-brands';

export const GENERIC_SERP_RELEVANCE = 0.5;
export const CATEGORY_NAME_COMPETITORS = 2;

export const fitsOwnListing = (
  keywordClass: KeywordClass | null | undefined,
): boolean => keywordClass !== 'competitorBrand';

export interface BrandProfile {
  own: readonly BrandName[];
  competitors: readonly BrandName[];
  categories: readonly BrandName[];
  identity: OwnIdentity;
}

export interface ClassifiableKeyword {
  text: string;
  flags: readonly SerpFlag[];
  serpRelevance: number | null;
  leaders?: readonly SerpLeader[];
}

const runsOf = (words: readonly string[]): string[][] =>
  words.flatMap((_, start) =>
    words
      .slice(start)
      .map((_word, length) => words.slice(start, start + length + 1)),
  );

const containsName = (words: readonly string[], name: BrandName): boolean =>
  [...name].every((brandWord) =>
    words.some((word) => wordMatches(word, brandWord)),
  ) || runsOf(words).some((run) => spellsJoined(run, [...name]));

const sameName = (left: BrandName, right: BrandName): boolean =>
  left.size === right.size &&
  containsName([...left], right) &&
  containsName([...right], left);

const isName = (name: BrandName | null): name is BrandName => name !== null;

export function brandProfileOf(input: {
  title: string | null;
  developer: string | null;
  storeAppId?: string | null;
  competitorTitles: readonly (string | null)[];
}): BrandProfile {
  const named = input.competitorTitles
    .map((title) => (title === null ? null : brandNameOf(title)))
    .filter(isName);
  const shared = (name: BrandName) =>
    named.filter((other) => sameName(name, other)).length >=
    CATEGORY_NAME_COMPETITORS;
  return {
    own: [
      input.title === null ? null : brandNameOf(input.title),
      developerNameOf(input.developer),
    ].filter(isName),
    competitors: named.filter((name) => !shared(name)),
    categories: named.filter(shared),
    identity: {
      appIds: input.storeAppId ? [input.storeAppId] : [],
      developerWords: developerWordsOf(input.developer),
    },
  };
}

export function profileForListing(
  profile: BrandProfile,
  listing: { words: readonly string[]; titles: readonly string[] },
): BrandProfile {
  const marketNames = listing.titles.map(brandNameOf).filter(isName);
  const listed = (name: BrandName) => containsName(listing.words, name);
  return {
    ...profile,
    own: [...profile.own, ...marketNames],
    competitors: profile.competitors.filter((name) => !listed(name)),
    categories: [...profile.categories, ...profile.competitors.filter(listed)],
  };
}

const overruledBySerp = ({
  flags,
  serpRelevance,
}: ClassifiableKeyword): boolean =>
  !flags.includes('brand') &&
  serpRelevance !== null &&
  serpRelevance >= GENERIC_SERP_RELEVANCE;

export function classifyKeyword(
  keyword: ClassifiableKeyword,
  profile: BrandProfile,
): KeywordClass {
  const words = contentWords(keyword.text);
  if (overruledBySerp(keyword)) return 'generic';
  const holds = (name: BrandName) => containsName(words, name);
  if (profile.own.some(holds)) return 'ownBrand';
  if (profile.competitors.some(holds)) return 'competitorBrand';
  if (profile.categories.some(holds)) return 'generic';
  if (namedByLeaders(words, keyword.leaders ?? [], profile.identity)) {
    return 'competitorBrand';
  }
  if (!keyword.flags.includes('brand')) return 'generic';
  const [first] = keyword.leaders ?? [];
  return first && isOwnLeader(first, profile.identity)
    ? 'ownBrand'
    : 'competitorBrand';
}
