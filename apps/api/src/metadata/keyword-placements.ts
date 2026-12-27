import { Store } from '@prisma/client';
import {
  ActionPlacement,
  contentWordsOf,
  countChars,
  freeChars,
  LintIssue,
  listedFormOf,
  MetadataField,
  MetadataFieldAudit,
  normalizeText,
  PlacementBlock,
  PlacementRemoval,
  readsInAnotherScript,
  STORE_FIELD_LIMITS,
  tokenize,
  TrackedKeywordItem,
} from '@asobeast/shared';
import { claimBlock } from './claim-blocks';
import { FieldSwap, FieldSwaps, fieldSwaps } from './field-swap';
import { STRONG_FIELDS } from './strong-fields';
import {
  draftedListing,
  draftTargetIn,
  ListingDraftTexts,
  withDraft,
} from './draft-coverage';
import { judgeKeywordCoverage } from './keyword-coverage-judge';
import { areLeftoverWords } from './leftover-words';
import { keywordFieldRemoval, withoutWords } from './keyword-field-move';
import {
  actionCoverageOf,
  ActionCoverageRow,
  auditedTexts,
  BuiltListingAudit,
  lintedFields,
  ListingAuditInputs,
} from './listing-audit-builder';
import {
  isStoreTranslation,
  LintSubject,
  ListingFieldTexts,
} from './listing-field-audits';
import { keywordFieldOf } from './listing-surfaces';
import { swapFactsOf } from './swap-facts';

export const PLACEMENT_FIELDS: Record<Store, readonly MetadataField[]> = {
  GOOGLE_PLAY: ['title', 'shortDescription', 'description'],
  APP_STORE: ['subtitle', 'keywordField', 'title'],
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
  swaps: FieldSwaps;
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

export const heldByStrongField = (
  row: ActionCoverageRow,
  store: Store,
): boolean =>
  row.strongSplit === true ||
  row.fields.some(
    ({ covered, field }) => covered && STRONG_FIELDS[store].includes(field),
  );

export function placementPurpose(
  row: ActionCoverageRow,
  store: Store,
): PlacementPurpose | null {
  if (row.uncovered) return 'cover';
  return row.wordsSplit || heldByStrongField(row, store) ? null : 'strengthen';
}

const ONLY_FREE_WORDS = 'only-free-words';
const LEFTOVER_WORDS = 'leftover-words';
export const KEYWORD_FIELD_UNSAVED = 'keyword-field-unsaved';
export const NOTHING_TO_REPLACE = 'nothing-to-replace';
export const TOO_MANY_KEEPS = 'too-many-keeps';
export const SWAP_MAX_KEEPS = 30;

interface MissingWords {
  words: string;
  forms?: Record<string, string>;
}

function missingWords(
  { audit, built, keyword, purpose }: PlacementInputs,
  field: MetadataField,
): MissingWords | null {
  const whole = { words: keyword.text };
  if (audit.app.store === Store.GOOGLE_PLAY) return whole;
  if (contentWordsOf(keyword.text).length === 0) return null;
  if (tokenize(keyword.text).length < 2) return whole;
  const present = new Set(
    WORD_SOURCES[purpose].flatMap((source) =>
      tokenize(fieldValue(built.fields, source)),
    ),
  );
  const absent = contentWordsOf(keyword.text).filter(
    (word) => !present.has(word),
  );
  const forms = new Map(
    absent.flatMap((word) => {
      const form = listedFormOf(word, present);
      return form === null ? [] : [[word, form] as const];
    }),
  );
  const missing = absent.filter((word) => !forms.has(word));
  if (missing.length === 0) return whole;
  return {
    words: missing.join(separatorOf(field)),
    ...(forms.size > 0 ? { forms: Object.fromEntries(forms) } : {}),
  };
}

const counts = (issue: LintIssue): boolean =>
  issue.severity === 'error' || COUNTED_WARNINGS.has(issue.rule);

const countedLintSubject = (subject: LintSubject): LintSubject => ({
  ...subject,
  trackedKeywords: [],
});

const withoutUnchangedDescription = (
  texts: ListingFieldTexts,
  draft: ListingDraftTexts,
): ListingFieldTexts =>
  draft.description === undefined ? { ...texts, description: '' } : texts;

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
  const drafted = lintedFields(
    audit,
    withoutUnchangedDescription(
      auditedTexts({ ...audit, sources, view }),
      draft,
    ),
    countedLintSubject(built.lintSubject),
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
      : judged.strongSplit ||
        judged.fields.some(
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
  ...(block === KEYWORD_FIELD_UNSAVED ? { free: 0 } : {}),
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

interface FieldRoom {
  limit: number;
  chars: number;
  current: string;
}

function swapBlocks(
  { keeps, freed }: FieldSwap,
  needs: number,
  { limit, chars }: FieldRoom,
): PlacementBlock[] {
  if (chars - freed + needs > limit) return [NOTHING_TO_REPLACE];
  return keeps.length > SWAP_MAX_KEEPS ? [TOO_MANY_KEEPS] : [];
}

function swapIn(
  { keyword, swaps }: PlacementInputs,
  { field, needs, free }: PlacementMeasure,
  fieldRoom: FieldRoom,
): Pick<KeywordPlacement, 'keeps' | 'blockedBy'> {
  if (needs <= free) return { blockedBy: [] };
  const swap = swaps(field, fieldRoom.current, keyword);
  return { keeps: swap.keeps, blockedBy: swapBlocks(swap, needs, fieldRoom) };
}

function blockBeforeDraft(
  inputs: PlacementInputs,
  { field, words }: PlacementMeasure,
  { limit, chars, current }: FieldRoom,
): PlacementBlock | null {
  const { app, view, ownNames, adFree = false } = inputs.audit;
  const { store } = app;
  const claim = claimBlock({
    field,
    keyword: inputs.keyword.text,
    words,
    current,
    paid: (view?.price ?? 0) > 0,
    adFree,
    ownNames,
  });
  if (claim) return claim;
  if (
    store === Store.APP_STORE &&
    field !== 'keywordField' &&
    areLeftoverWords(words, contentWordsOf(inputs.keyword.text))
  ) {
    return LEFTOVER_WORDS;
  }
  if (field === 'keywordField' && !keywordFieldKnown(inputs)) {
    return KEYWORD_FIELD_UNSAVED;
  }
  if (isStoreTranslation(store, { field, chars, limit })) return 'over-limit';
  return countChars(words) > limit ? 'too-long' : null;
}

function placementIn(
  inputs: PlacementInputs,
  field: MetadataField,
): KeywordPlacement {
  const limit = STORE_FIELD_LIMITS[inputs.audit.app.store][field]!.limit;
  const missing = missingWords(inputs, field);
  const words = missing?.words ?? inputs.keyword.text;
  const current = fieldValue(inputs.built.fields, field);
  const addition =
    current.length === 0 ? words : `${separatorOf(field)}${words}`;
  const chars = countChars(current);
  const needs = countChars(addition);
  const free = freeChars(limit, chars);
  const measure = { field, words, needs, free };
  const fieldRoom = { limit, chars, current };
  const block =
    missing === null
      ? ONLY_FREE_WORDS
      : blockBeforeDraft(inputs, measure, fieldRoom);
  if (block) return blockedPlacement(measure, block);
  const room = needs <= free;
  const witness = room ? `${current}${addition}` : words;
  const removes = keywordFieldMove(inputs, words);
  const draft: ListingDraftTexts = {
    [field]: witness,
    ...(removes ? { keywordField: keywordFieldAfter(inputs, removes) } : {}),
  };
  const swap = swapIn(inputs, measure, fieldRoom);
  const blocked = blocksOf(inputs, field, draft, words);
  return {
    ...measure,
    ...swap,
    room,
    after: room ? witness : null,
    blockedBy: blocked.length > 0 ? blocked : swap.blockedBy,
    ...(removes ? { removes } : {}),
    ...(missing?.forms ? { forms: missing.forms } : {}),
    ...(field !== 'keywordField' &&
    readsInAnotherScript(
      words,
      current || fieldValue(inputs.built.fields, 'title'),
    )
      ? { otherScript: true as const }
      : {}),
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
  tracked: readonly TrackedKeywordItem[],
  provenName: string | null = null,
): KeywordPlacements {
  const purposes = new Map(
    actionCoverageOf(built)
      .filter((row) => row.country === audit.market)
      .map((row) => [row.keywordId, placementPurpose(row, audit.app.store)]),
  );
  const swaps = fieldSwaps(swapFactsOf(audit, built, tracked, provenName));
  return new Map(
    audit.active.flatMap((keyword) => {
      const purpose = purposes.get(keyword.keywordId);
      return purpose
        ? [
            [
              keyword.keywordId,
              keywordPlacements({ audit, built, keyword, purpose, swaps }),
            ] as const,
          ]
        : [];
    }),
  );
}
