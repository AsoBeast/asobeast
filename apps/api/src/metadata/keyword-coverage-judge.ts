import { Store } from '@prisma/client';
import {
  contentWordsOf,
  CoverageFieldStatus,
  freeWordsOf,
  MetadataField,
} from '@asobeast/shared';
import { ListingTexts, LocalizedTexts } from '../apps/listing-texts';
import { fieldCoverage } from '../keywords/keyword-coverage';
import { spellingKey } from '../keywords/spelling-key';
import {
  FieldPhrases,
  JudgingSurfaces,
  judgingSurfaces,
} from './listing-surfaces';
import {
  holdsWordsOf,
  judgeFields,
  Surface,
  wordsSplit,
} from './localized-coverage';
import { STRONG_FIELDS } from './strong-fields';

const STRONG_SPLIT_FIELDS: ReadonlySet<MetadataField> = new Set(
  STRONG_FIELDS.APP_STORE,
);

export interface CoverageSources {
  listings: ReadonlyMap<string, ListingTexts>;
  localized: ReadonlyMap<string, readonly LocalizedTexts[]>;
  keywordFields: FieldPhrases;
  importedFields: ReadonlySet<string>;
}

export interface KeywordCoverage {
  fields: CoverageFieldStatus[];
  listingCountry: string;
  uncovered: boolean;
  wordsSplit: boolean;
  strongSplit: boolean;
}

export interface JudgedApp {
  store: Store;
  country: string;
  defaultLocalization: string | null;
}

export interface KeywordSurfaces extends JudgingSurfaces {
  listingCountry: string;
}

export function keywordSurfaces(
  app: JudgedApp,
  country: string,
  sources: CoverageSources,
): KeywordSurfaces {
  const listingCountry = sources.listings.has(country) ? country : app.country;
  return {
    listingCountry,
    ...judgingSurfaces(
      {
        store: app.store,
        country: listingCountry,
        home: listingCountry === app.country,
        defaultLocalization: app.defaultLocalization,
        listing: sources.listings.get(listingCountry),
        captured: sources.localized.get(listingCountry) ?? [],
      },
      sources.keywordFields,
    ),
  };
}

export function judgeKeywordCoverage(
  app: JudgedApp,
  keyword: { text: string; country: string },
  sources: CoverageSources,
): KeywordCoverage {
  const { listingCountry, surfaces, localized } = keywordSurfaces(
    app,
    keyword.country,
    sources,
  );
  const fields = judgeFields(keyword.text, surfaces, localized);
  const missing = fields.every((field) => !field.covered);
  const split =
    missing &&
    app.store === Store.APP_STORE &&
    wordsSplit(keyword.text, surfaces, localized);
  return {
    fields,
    listingCountry,
    uncovered:
      missing && !split && fields.every((field) => field.unread !== true),
    wordsSplit: split,
    strongSplit:
      app.store === Store.APP_STORE &&
      wordsSplit(keyword.text, surfaces, localized, STRONG_SPLIT_FIELDS),
  };
}

interface FoldedSurfaces {
  surfaces: Surface[];
  covers: ((keyword: string) => boolean)[];
}

const foldedSurfaces = (surfaces: readonly Surface[]): FoldedSurfaces => {
  const folded = surfaces.map((surface) => ({
    ...surface,
    value: spellingKey(surface.value),
  }));
  return {
    surfaces: folded,
    covers: folded.map(({ value }) => fieldCoverage(value)),
  };
};

export function anotherSpellingFinder(
  app: JudgedApp,
  sources: CoverageSources,
): (keyword: { text: string; country: string }) => boolean {
  const markets = new Map<string, FoldedSurfaces[]>();
  const listingsOf = (country: string): FoldedSurfaces[] => {
    const known = markets.get(country);
    if (known) return known;
    const { surfaces, localized } = keywordSurfaces(app, country, sources);
    const folded = [
      surfaces,
      ...localized.map((listing) => listing.surfaces),
    ].map(foldedSurfaces);
    markets.set(country, folded);
    return folded;
  };
  return ({ text, country }) => {
    const phrase = spellingKey(text);
    const words = contentWordsOf(text).map(spellingKey);
    if (words.some((word) => freeWordsOf(word).size > 0)) return false;
    const splits = app.store === Store.APP_STORE && words.length > 0;
    return listingsOf(country).some(
      ({ surfaces, covers }) =>
        covers.some((holds) => holds(phrase)) ||
        (splits && holdsWordsOf(surfaces, words)),
    );
  };
}

export interface JudgedCoverage {
  fields: readonly CoverageFieldStatus[];
  wordsSplit?: boolean;
  strongSplit?: boolean;
}

export function unreadCouldHold(
  coverage: JudgedCoverage,
  within: readonly MetadataField[] = coverage.fields.map(({ field }) => field),
): boolean {
  const judged = coverage.fields.filter(({ field }) => within.includes(field));
  return (
    coverage.wordsSplit !== true &&
    coverage.strongSplit !== true &&
    !judged.some((status) => status.covered) &&
    judged.some((status) => status.unread === true)
  );
}
