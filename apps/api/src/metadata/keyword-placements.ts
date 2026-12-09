import { Store } from '@prisma/client';
import {
  ActionPlacement,
  contentWordsOf,
  countChars,
  freeChars,
  isContainedInPresent,
  KeywordCoverageRow,
  LintIssue,
  MetadataField,
  MetadataFieldAudit,
  normalizeText,
  PlacementBlock,
  PlacementRemoval,
  STORE_FIELD_LIMITS,
  tokenize,
  TrackedKeywordItem,
  wordsToAdd,
} from '@asobeast/shared';
import {
  draftedListing,
  draftTargetIn,
  ListingDraftTexts,
  withDraft,
} from './draft-coverage';
import { judgeKeywordCoverage } from './keyword-coverage-judge';
import { keywordFieldRemoval, withoutWords } from './keyword-field-move';
import {
  auditedTexts,
  BuiltListingAudit,
  ListingAuditInputs,
} from './listing-audit-builder';
import { lintContextOf, listingFieldAudits } from './listing-field-audits';
import { keywordFieldOf } from './listing-surfaces';

export const PLACEMENT_FIELDS: Record<Store, readonly MetadataField[]> = {
  GOOGLE_PLAY: ['title', 'shortDescription', 'description'],
  APP_STORE: ['subtitle', 'keywordField', 'title'],
};

export const STRONG_FIELDS: Record<Store, readonly MetadataField[]> = {
  APP_STORE: ['title', 'subtitle'],
  GOOGLE_PLAY: ['title', 'shortDescription'],
};

export type PlacementPurpose = 'cover' | 'strengthen';

const PURPOSE_FIELDS: Record<
  PlacementPurpose,
  Record<Store, readonly MetadataField[]>
> = {
  cover: PLACEMENT_FIELDS,
  strengthen: STRONG_FIELDS,
};

const WORD_SOURCES: Record<PlacementPurpose, readonly MetadataField[]> = {
  cover: ['title', 'subtitle', 'keywordField'],
  strengthen: ['title', 'subtitle'],
};

export interface KeywordPlacement extends ActionPlacement {
  after: string | null;
  blockedBy: PlacementBlock[];
}

export type KeywordPlacements = ReadonlyMap<string, KeywordPlacement[]>;

export interface PlacementInputs {
  audit: ListingAuditInputs;
  built: BuiltListingAudit;
  keyword: TrackedKeywordItem;
  purpose: PlacementPurpose;
}

const LIST_SEPARATOR = ',';
const TEXT_SEPARATOR = ' ';
const COUNTED_WARNINGS: ReadonlySet<string> = new Set([
  'keyword-stuffing',
  'policy-term',
]);

const separatorOf = (field: MetadataField): string =>
  field === 'keywordField' ? LIST_SEPARATOR : TEXT_SEPARATOR;

const fieldValue = (
  fields: readonly MetadataFieldAudit[],
  field: MetadataField,
): string => fields.find((entry) => entry.field === field)?.value ?? '';

export function placementPurpose(
  row: KeywordCoverageRow,
  store: Store,
): PlacementPurpose | null {
  if (row.uncovered) return 'cover';
  if (row.wordsSplit) return null;
  const strong = STRONG_FIELDS[store];
  return row.fields.some(
    (status) => status.covered && strong.includes(status.field),
  )
    ? null
    : 'strengthen';
}

const ONLY_FREE_WORDS = 'only-free-words';
export const KEYWORD_FIELD_UNSAVED = 'keyword-field-unsaved';

function missingWords(
  { audit, built, keyword, purpose }: PlacementInputs,
  field: MetadataField,
): string | null {
  if (audit.app.store === Store.GOOGLE_PLAY) return keyword.text;
  if (contentWordsOf(keyword.text).length === 0) return null;
  if (tokenize(keyword.text).length < 2) return keyword.text;
  const present = new Set(
    WORD_SOURCES[purpose].flatMap((source) =>
      tokenize(fieldValue(built.fields, source)),
    ),
  );
  const missing =
    purpose === 'cover'
      ? wordsToAdd(keyword.text, present)
      : tokenize(keyword.text).filter(
          (word) => !present.has(word) && !isContainedInPresent(word, present),
        );
  return missing.length === 0 ? keyword.text : missing.join(separatorOf(field));
}

const counts = (issue: LintIssue): boolean =>
  issue.severity === 'error' || COUNTED_WARNINGS.has(issue.rule);

const issueKey = (field: MetadataField, issue: LintIssue): string =>
  `${field}\u0000${issue.rule}\u0000${issue.offendingText ?? ''}`;

const countedIssues = (
  fields: readonly MetadataFieldAudit[],
): Map<string, string> =>
  new Map(
    fields.flatMap((field) =>
      field.issues
        .filter(counts)
        .map((issue) => [issueKey(field.field, issue), issue.rule] as const),
    ),
  );

const writes = (words: string) => {
  const written = ` ${normalizeText(words)} `;
  return (issue: LintIssue): boolean => {
    const offending = normalizeText(issue.offendingText ?? '');
    return offending.length > 0 && written.includes(` ${offending} `);
  };
};

const writtenIssues = (
  fields: readonly MetadataFieldAudit[],
  field: MetadataField,
  words: string,
): string[] =>
  (fields.find((entry) => entry.field === field)?.issues ?? [])
    .filter((issue) => counts(issue) && writes(words)(issue))
    .map((issue) => issue.rule);

function blocksOf(
  inputs: PlacementInputs,
  field: MetadataField,
  draft: ListingDraftTexts,
  words: string,
): PlacementBlock[] {
  const { audit, built, keyword } = inputs;
  const target = draftTargetIn(audit.app, audit.market, audit.localization);
  const sources = withDraft(audit.sources, audit.app, target, draft);
  const view =
    draftedListing(audit.app, sources, target, audit.market) ?? audit.view;
  const texts = auditedTexts({ ...audit, sources, view });
  const drafted = listingFieldAudits(
    audit.app.store,
    texts,
    lintContextOf(texts, built.lintSubject),
  );
  const before = countedIssues(built.fields);
  const added = [
    ...[...countedIssues(drafted)]
      .filter(([key]) => !before.has(key))
      .map(([, rule]) => rule),
    ...writtenIssues(drafted, field, words),
  ];
  const judged = judgeKeywordCoverage(audit.app, keyword, sources);
  const covered =
    inputs.purpose === 'cover'
      ? !judged.uncovered
      : judged.fields.some(
          (status) => status.field === field && status.covered,
        );
  return [...new Set([...added, ...(covered ? [] : ['not-covered'])])].sort();
}

const keywordFieldMove = (
  { audit, built, purpose }: PlacementInputs,
  words: string,
): PlacementRemoval | null =>
  audit.app.store === Store.APP_STORE && purpose === 'strengthen'
    ? keywordFieldRemoval(fieldValue(built.fields, 'keywordField'), words)
    : null;

const keywordFieldAfter = (
  { built }: PlacementInputs,
  removes: PlacementRemoval,
): string =>
  withoutWords(
    fieldValue(built.fields, 'keywordField'),
    removes.words.split(LIST_SEPARATOR),
  );

type PlacementMeasure = Pick<
  KeywordPlacement,
  'field' | 'words' | 'needs' | 'free'
>;

const blockedPlacement = (
  measure: PlacementMeasure,
  block: PlacementBlock,
): KeywordPlacement => ({
  ...measure,
  room: false,
  after: null,
  blockedBy: [block],
});

const keywordFieldKnown = ({ audit }: PlacementInputs): boolean => {
  const target = draftTargetIn(audit.app, audit.market, audit.localization);
  if (target.store !== Store.APP_STORE) return true;
  return (
    keywordFieldOf(audit.sources.keywordFields, target.localization) !== '' ||
    audit.sources.importedFields.has(target.localization)
  );
};

const unsavedKeywordField = (measure: PlacementMeasure): KeywordPlacement => ({
  ...blockedPlacement(measure, KEYWORD_FIELD_UNSAVED),
  free: 0,
});

function placementIn(
  inputs: PlacementInputs,
  field: MetadataField,
): KeywordPlacement {
  const limit = STORE_FIELD_LIMITS[inputs.audit.app.store][field]!.limit;
  const missing = missingWords(inputs, field);
  const words = missing ?? inputs.keyword.text;
  const current = fieldValue(inputs.built.fields, field);
  const addition =
    current.length === 0 ? words : `${separatorOf(field)}${words}`;
  const needs = countChars(addition);
  const free = freeChars(limit, countChars(current));
  const measure = { field, words, needs, free };
  if (missing === null) return blockedPlacement(measure, ONLY_FREE_WORDS);
  if (field === 'keywordField' && !keywordFieldKnown(inputs)) {
    return unsavedKeywordField(measure);
  }
  if (countChars(words) > limit) return blockedPlacement(measure, 'too-long');
  const room = needs <= free;
  const witness = room ? `${current}${addition}` : words;
  const removes = keywordFieldMove(inputs, words);
  const draft: ListingDraftTexts = {
    [field]: witness,
    ...(removes ? { keywordField: keywordFieldAfter(inputs, removes) } : {}),
  };
  return {
    ...measure,
    room,
    after: room ? witness : null,
    blockedBy: blocksOf(inputs, field, draft, words),
    ...(removes ? { removes } : {}),
  };
}

export function keywordPlacements(inputs: PlacementInputs): KeywordPlacement[] {
  return PURPOSE_FIELDS[inputs.purpose][inputs.audit.app.store].map((field) =>
    placementIn(inputs, field),
  );
}

export function marketPlacements(
  audit: ListingAuditInputs,
  built: BuiltListingAudit,
): KeywordPlacements {
  const purposes = new Map(
    built.coverage
      .filter((row) => row.country === audit.market)
      .map((row) => [row.keywordId, placementPurpose(row, audit.app.store)]),
  );
  return new Map(
    audit.active.flatMap((keyword) => {
      const purpose = purposes.get(keyword.keywordId);
      return purpose
        ? [
            [
              keyword.keywordId,
              keywordPlacements({ audit, built, keyword, purpose }),
            ] as const,
          ]
        : [];
    }),
  );
}
