import {
  KeywordClass,
  KeywordClassSource,
  namesPrice,
  SerpFlag,
  searchKey,
  tokenize,
} from '@asobeast/shared';
import { SerpLeader } from '../scoring/score-signals';
import {
  BrandName,
  brandNameOf,
  containsName,
  contentWords,
  developerNameOf,
  developerWordsOf,
} from './brand-words';
import {
  namedByLeaders,
  namedByOneDeveloper,
  namedByOwnLeaders,
} from './leader-brands';
import { isOwnLeader, OwnIdentity } from './leader-words';
import { rivalNameFinder } from './rival-names';

export const GENERIC_SERP_RELEVANCE = 0.5;
export const CATEGORY_NAME_COMPETITORS = 2;

export const fitsOwnListing = (
  keywordClass: KeywordClass | null | undefined,
): boolean => keywordClass !== 'competitorBrand';

interface JudgedKeyword {
  keywordClass?: KeywordClass | null;
  possibleBrand?: boolean;
}

export const namesNoOtherApp = (keyword: JudgedKeyword): boolean =>
  fitsOwnListing(keyword.keywordClass) && !keyword.possibleBrand;

export const safeToSuggest = (
  keyword: JudgedKeyword & { text: string },
): boolean => namesNoOtherApp(keyword) && !namesPrice(keyword.text);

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

const sameName = (left: BrandName, right: BrandName): boolean =>
  new Set(left).size === new Set(right).size &&
  containsName(left, right) &&
  containsName(right, left);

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
    identity: { ...profile.identity, listingWords: listing.words },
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
  const holds = (name: BrandName) => containsName(words, name);
  const leaders = keyword.leaders ?? [];
  if (overruledBySerp(keyword)) {
    const sharedName =
      profile.own.some(holds) || profile.categories.some(holds);
    return !sharedName && namedByOneDeveloper(words, leaders, profile.identity)
      ? 'competitorBrand'
      : 'generic';
  }
  if (profile.own.some(holds)) return 'ownBrand';
  if (profile.competitors.some(holds)) return 'competitorBrand';
  if (profile.categories.some(holds)) return 'generic';
  if (namedByLeaders(words, leaders, profile.identity)) {
    return 'competitorBrand';
  }
  if (namedByOwnLeaders(words, leaders, profile.identity)) return 'ownBrand';
  if (!keyword.flags.includes('brand')) return 'generic';
  const [first] = leaders;
  return first && isOwnLeader(first, profile.identity)
    ? 'ownBrand'
    : 'competitorBrand';
}

const searchWords = (text: string): string[] => tokenize(text).map(searchKey);

export interface ClassedKeyword {
  text: string;
  country: string;
  keywordClass?: KeywordClass;
  keywordClassSource?: KeywordClassSource;
  possibleBrand?: boolean;
}

const namesRival = (keyword: ClassedKeyword): boolean =>
  keyword.keywordClass === 'competitorBrand' &&
  (keyword.keywordClassSource === 'owner' ||
    contentWords(keyword.text).length > 0);

export function withTrackedRivalNames<T extends ClassedKeyword>(
  keywords: readonly T[],
): T[] {
  const rivals = keywords
    .filter(namesRival)
    .map(({ country, text }) => ({ country, name: searchWords(text) }))
    .filter(({ name }) => name.length > 0);
  const namesIn = (market: string): BrandName[] =>
    rivals.filter(({ country }) => country === market).map(({ name }) => name);
  const finders = new Map(
    [...new Set(rivals.map(({ country }) => country))].map((market) => [
      market,
      rivalNameFinder(namesIn(market)),
    ]),
  );
  const holdsRivalName = ({ country, text }: T): boolean =>
    finders.get(country)?.(searchWords(text)) ?? false;
  return keywords.map((keyword) =>
    keyword.keywordClassSource === 'detected' &&
    keyword.keywordClass === 'generic' &&
    holdsRivalName(keyword)
      ? {
          ...keyword,
          keywordClass: 'competitorBrand',
          possibleBrand: undefined,
        }
      : keyword,
  );
}
