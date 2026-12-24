import { Store } from '@prisma/client';
import {
  AppStoreLocalization,
  defaultLocalizationIn,
  KeywordCoverageRow,
  KeywordFieldSuggestion,
  MetadataField,
  MetadataFieldAudit,
  TrackedKeywordItem,
} from '@asobeast/shared';
import { ListingTexts } from '../apps/listing-texts';
import { judgedListingLanguages } from '../keywords/listing-languages';
import {
  anotherSpellingFinder,
  CoverageSources,
  JudgedApp,
  judgeKeywordCoverage,
} from './keyword-coverage-judge';
import { suggestKeywordField } from './keyword-field-suggestion';
import {
  lintContextOf,
  LintSubject,
  listingFieldAudits,
  ListingFieldTexts,
  listingFieldTexts,
  liveFieldAudits,
} from './listing-field-audits';
import { keywordFieldOf } from './listing-surfaces';

export type JudgedCoverageRow = KeywordCoverageRow & { listingCountry: string };

export type ActionCoverageRow = KeywordCoverageRow & {
  strongSplit?: boolean;
  otherSpelling?: boolean;
};

export interface ListingAuditInputs {
  app: JudgedApp;
  appName: string | null;
  market: string;
  localization: AppStoreLocalization | null;
  active: TrackedKeywordItem[];
  competitorNames: readonly string[];
  ownNames: readonly string[];
  adFree?: boolean;
  sources: CoverageSources;
  view: ListingTexts | undefined;
  editedFields: ReadonlySet<MetadataField>;
}

export interface BuiltListingAudit {
  fields: MetadataFieldAudit[];
  coverage: JudgedCoverageRow[];
  strongSplit: ReadonlySet<string>;
  otherSpelling: ReadonlySet<string>;
  keywordFieldSuggestion: KeywordFieldSuggestion | null;
  lintSubject: LintSubject;
}

type JudgedListingCoverage = Pick<
  BuiltListingAudit,
  'coverage' | 'strongSplit' | 'otherSpelling'
>;

function judgeCoverage(
  app: JudgedApp,
  active: TrackedKeywordItem[],
  sources: CoverageSources,
): JudgedListingCoverage {
  const spelledOtherwise = anotherSpellingFinder(app, sources);
  const judged = active.map((item) => ({
    item,
    ...judgeKeywordCoverage(app, item, sources),
  }));
  return {
    coverage: judged.map(
      ({ item, fields, listingCountry, uncovered, wordsSplit }) => ({
        keywordId: item.keywordId,
        text: item.text,
        bucket: item.bucket,
        fields,
        uncovered,
        ...(wordsSplit ? { wordsSplit } : {}),
        country: item.country,
        listingCountry,
      }),
    ),
    strongSplit: new Set(
      judged
        .filter(({ strongSplit }) => strongSplit)
        .map(({ item }) => item.keywordId),
    ),
    otherSpelling: new Set(
      judged
        .filter(({ item, uncovered }) => uncovered && spelledOtherwise(item))
        .map(({ item }) => item.keywordId),
    ),
  };
}

export function actionCoverageOf({
  coverage,
  strongSplit,
  otherSpelling,
}: JudgedListingCoverage): ActionCoverageRow[] {
  return coverage.map((row) => {
    if (strongSplit.has(row.keywordId)) return { ...row, strongSplit: true };
    return otherSpelling.has(row.keywordId)
      ? { ...row, otherSpelling: true }
      : row;
  });
}

export function auditedTexts(
  inputs: Pick<
    ListingAuditInputs,
    'app' | 'market' | 'localization' | 'sources' | 'view'
  >,
): ListingFieldTexts {
  const { app, market, localization, sources, view } = inputs;
  const keywordFieldValue =
    app.store === Store.APP_STORE
      ? keywordFieldOf(
          sources.keywordFields,
          localization ?? defaultLocalizationIn(app, market),
        )
      : '';
  return listingFieldTexts(view, keywordFieldValue);
}

export function lintedFields(
  { app, editedFields }: Pick<ListingAuditInputs, 'app' | 'editedFields'>,
  texts: ListingFieldTexts,
  subject: LintSubject,
): MetadataFieldAudit[] {
  const audits = listingFieldAudits(
    app.store,
    texts,
    lintContextOf(texts, subject),
  );
  return liveFieldAudits(app.store, audits, editedFields);
}

export function buildListingAudit(
  inputs: ListingAuditInputs,
): BuiltListingAudit {
  const { app, market, localization, active, sources } = inputs;
  const viewLocalization = localization ?? defaultLocalizationIn(app, market);
  const lintSubject: LintSubject = {
    appName: inputs.appName,
    competitorNames: inputs.competitorNames,
    trackedKeywords: active.map((item) => item.text),
    ownNames: inputs.ownNames,
    languages: judgedListingLanguages(app, market, localization),
  };
  const texts = auditedTexts(inputs);
  const fields = lintedFields(inputs, texts, lintSubject);
  const judged = judgeCoverage(app, active, sources);
  return {
    fields,
    ...judged,
    keywordFieldSuggestion:
      app.store === Store.APP_STORE
        ? suggestKeywordField(
            active.filter((item) => item.country === market),
            judged.coverage.filter((row) => row.country === market),
            viewLocalization,
            { texts, appName: inputs.appName },
          )
        : null,
    lintSubject,
  };
}
