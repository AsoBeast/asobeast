import { Store } from '@prisma/client';
import { CoverageFieldStatus, MetadataField } from '@asobeast/shared';
import { ListingTexts, LocalizedTexts } from '../apps/listing-texts';
import {
  FieldPhrases,
  JudgingSurfaces,
  judgingSurfaces,
} from './listing-surfaces';
import { judgeFields, wordsSplit } from './localized-coverage';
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
