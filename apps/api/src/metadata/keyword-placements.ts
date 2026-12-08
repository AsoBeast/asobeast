import { Store } from '@prisma/client';
import {
  ActionPlacement,
  countChars,
  LintIssue,
  MetadataField,
  MetadataFieldAudit,
  PlacementBlock,
  STORE_FIELD_LIMITS,
  tokenize,
  TrackedKeywordItem,
} from '@asobeast/shared';
import {
  draftedListing,
  draftTargetIn,
  ListingDraftTexts,
  withDraft,
} from './draft-coverage';
import { judgeKeywordCoverage } from './keyword-coverage-judge';
import {
  auditedTexts,
  BuiltListingAudit,
  ListingAuditInputs,
} from './listing-audit-builder';
import { lintContextOf, listingFieldAudits } from './listing-field-audits';

export const PLACEMENT_FIELDS: Record<Store, readonly MetadataField[]> = {
  GOOGLE_PLAY: ['title', 'shortDescription', 'description'],
  APP_STORE: ['subtitle', 'keywordField', 'title'],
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
}

const LIST_SEPARATOR = ',';
const TEXT_SEPARATOR = ' ';
const COUNTED_WARNINGS: ReadonlySet<string> = new Set(['keyword-stuffing']);

const separatorOf = (field: MetadataField): string =>
  field === 'keywordField' ? LIST_SEPARATOR : TEXT_SEPARATOR;

const fieldValue = (
  fields: readonly MetadataFieldAudit[],
  field: MetadataField,
): string => fields.find((entry) => entry.field === field)?.value ?? '';

function missingWords(
  { audit, built, keyword }: PlacementInputs,
  field: MetadataField,
): string {
  const tokens = tokenize(keyword.text);
  if (audit.app.store === Store.GOOGLE_PLAY || tokens.length < 2) {
    return keyword.text;
  }
  const present = new Set(
    (['title', 'subtitle', 'keywordField'] as const).flatMap((source) =>
      tokenize(fieldValue(built.fields, source)),
    ),
  );
  const missing = tokens.filter((token) => !present.has(token));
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

function blocksOf(
  inputs: PlacementInputs,
  field: MetadataField,
  witness: string,
): PlacementBlock[] {
  const { audit, built, keyword } = inputs;
  const target = draftTargetIn(audit.app, audit.market, audit.localization);
  const draft: ListingDraftTexts = { [field]: witness };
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
  const added = [...countedIssues(drafted)]
    .filter(([key]) => !before.has(key))
    .map(([, rule]) => rule);
  const covered = !judgeKeywordCoverage(audit.app, keyword, sources).uncovered;
  return [...new Set([...added, ...(covered ? [] : ['not-covered'])])].sort();
}

function placementIn(
  inputs: PlacementInputs,
  field: MetadataField,
): KeywordPlacement {
  const limit = STORE_FIELD_LIMITS[inputs.audit.app.store][field]!.limit;
  const words = missingWords(inputs, field);
  const current = fieldValue(inputs.built.fields, field);
  const addition =
    current.length === 0 ? words : `${separatorOf(field)}${words}`;
  const needs = countChars(addition);
  const free = limit - countChars(current);
  if (countChars(words) > limit) {
    return {
      field,
      words,
      needs,
      free,
      room: false,
      after: null,
      blockedBy: ['too-long'],
    };
  }
  const room = needs <= free;
  const witness = room ? `${current}${addition}` : words;
  return {
    field,
    words,
    needs,
    free,
    room,
    after: room ? witness : null,
    blockedBy: blocksOf(inputs, field, witness),
  };
}

export function keywordPlacements(inputs: PlacementInputs): KeywordPlacement[] {
  return PLACEMENT_FIELDS[inputs.audit.app.store].map((field) =>
    placementIn(inputs, field),
  );
}

export function marketPlacements(
  audit: ListingAuditInputs,
  built: BuiltListingAudit,
): KeywordPlacements {
  const uncovered = new Set(
    built.coverage
      .filter((row) => row.uncovered && row.country === audit.market)
      .map((row) => row.keywordId),
  );
  return new Map(
    audit.active
      .filter((keyword) => uncovered.has(keyword.keywordId))
      .map((keyword) => [
        keyword.keywordId,
        keywordPlacements({ audit, built, keyword }),
      ]),
  );
}
