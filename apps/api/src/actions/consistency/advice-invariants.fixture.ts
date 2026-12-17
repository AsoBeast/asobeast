import { Store } from '@prisma/client';
import {
  ActionPlacement,
  asksPossibleBrand,
  contentWordsOf,
  listedFormOf,
  tokenize,
} from '@asobeast/shared';
import { ActionContext } from '../action-context';
import { appListings } from '../action-market-metadata';
import { detectActions, PreviewedAction } from '../action-preview';
import { FIELD_TAKEN_BLOCK, PLANNED_WORDS_BLOCK } from '../placement-plan';
import { draftFor } from './apply-advice.fixture';
import {
  appliedListing,
  CASE_APP_ID,
  caseKeywordId,
  contextOf,
  draftedContextOf,
  ListingCase,
} from './listing-case.fixture';

export const MAX_ADVICE_ROUNDS = 3;

const LISTING_RULES: ReadonlySet<string> = new Set([
  'keyword.add_uncovered',
  'keyword.push_to_top10',
  'metadata.fix_lint',
]);

const KEYWORD_RULES: ReadonlySet<string> = new Set([
  'keyword.add_uncovered',
  'keyword.push_to_top10',
]);

const caseMarkets = (context: ActionContext) =>
  appListings(context.apps.find((app) => app.id === CASE_APP_ID)!);

const COUNTED_WARNINGS: ReadonlySet<string> = new Set([
  'keyword-stuffing',
  'policy-term',
]);

const countedIssues = (context: ActionContext): Set<string> =>
  new Set(
    caseMarkets(context).flatMap((market) =>
      market.fields.flatMap((field) =>
        field.issues
          .filter(
            (issue) =>
              issue.severity === 'error' || COUNTED_WARNINGS.has(issue.rule),
          )
          .map(
            (issue) =>
              `${market.country} ${field.field} ${issue.rule} "${issue.offendingText ?? ''}"`,
          ),
      ),
    ),
  );

const coveredKeywords = (context: ActionContext): Set<string> =>
  new Set(
    caseMarkets(context).flatMap((market) =>
      market.coverage
        .filter((row) => !row.uncovered)
        .map((row) => `${market.country} ${row.text}`),
    ),
  );

const listingKey = (action: PreviewedAction): string =>
  `${action.rule} ${action.keywordId ?? action.discriminator}`;

const liveListingFingerprints = (actions: PreviewedAction[]): Set<string> =>
  new Set(
    actions
      .filter((action) => !action.withheld && LISTING_RULES.has(action.rule))
      .map(listingKey),
  );

const PLAN_BLOCKS = new Set([PLANNED_WORDS_BLOCK, FIELD_TAKEN_BLOCK]);

const waitsOnPlan = (action: PreviewedAction): boolean =>
  action.withheld === true &&
  ((action.evidence as { blockedBy?: string[] }).blockedBy ?? []).some(
    (block) => PLAN_BLOCKS.has(block),
  );

const planWaits = (actions: PreviewedAction[]): Set<string> =>
  new Set(actions.filter(waitsOnPlan).map(listingKey));

const evidenceField = (action: PreviewedAction, key: string): unknown =>
  (action.evidence as unknown as Record<string, unknown>)[key];

const nonEmpty = (value: unknown): boolean =>
  Array.isArray(value) ? value.length > 0 : value !== undefined;

export function appliedActionResolves(
  action: PreviewedAction,
  after: ActionContext,
  now: Date,
): string[] {
  const still = detectActions(after, now).find(
    (next) => next.fingerprint === action.fingerprint && !next.withheld,
  );
  return still
    ? [`I1 ${action.rule} ${action.keywordId} is still live after its advice`]
    : [];
}

export function noNewErrors(
  before: ActionContext,
  after: ActionContext,
): string[] {
  const known = countedIssues(before);
  return [...countedIssues(after)]
    .filter((issue) => !known.has(issue))
    .map((issue) => `I2 new error ${issue}`);
}

export function noLostCoverage(
  before: ActionContext,
  after: ActionContext,
): string[] {
  const kept = coveredKeywords(after);
  return [...coveredKeywords(before)]
    .filter((keyword) => !kept.has(keyword))
    .map((keyword) => `I3 lost coverage of ${keyword}`);
}

export function applyAll(
  listing: ListingCase,
  actions: PreviewedAction[],
): { listing: ListingCase; applied: number } {
  let current = listing;
  let applied = 0;
  for (const action of actions) {
    const draft = draftFor(action, current);
    if (!draft) continue;
    current = appliedListing(current, draft);
    applied += 1;
  }
  return { listing: current, applied };
}

export function adviceSettles(listing: ListingCase, now: Date): string[] {
  const failures: string[] = [];
  const resolved = new Set<string>();
  let current = listing;
  let actions = detectActions(contextOf(current, now), now);
  let live = liveListingFingerprints(actions);
  let waiting = planWaits(actions);
  for (let round = 1; round <= MAX_ADVICE_ROUNDS; round += 1) {
    const next = applyAll(current, actions);
    if (next.applied === 0) return failures;
    current = next.listing;
    actions = detectActions(contextOf(current, now), now);
    const nextLive = liveListingFingerprints(actions);
    for (const fingerprint of nextLive) {
      if (resolved.has(fingerprint)) {
        failures.push(`I4 round ${round} brought back ${fingerprint}`);
      } else if (!live.has(fingerprint) && !waiting.has(fingerprint)) {
        failures.push(`I4 round ${round} opened ${fingerprint}`);
      }
    }
    for (const fingerprint of live) {
      if (!nextLive.has(fingerprint)) resolved.add(fingerprint);
    }
    live = nextLive;
    waiting = planWaits(actions);
  }
  return applyAll(current, actions).applied === 0
    ? failures
    : [
        ...failures,
        `I4 advice still pending after ${MAX_ADVICE_ROUNDS} rounds`,
      ];
}

export function allAtOnceHolds(listing: ListingCase, now: Date): string[] {
  const before = contextOf(listing, now);
  const after = contextOf(
    applyAll(listing, detectActions(before, now)).listing,
    now,
  );
  return [...noNewErrors(before, after), ...noLostCoverage(before, after)].map(
    (failure) => `I5 ${failure}`,
  );
}

export function everyKeywordActionPlaced(actions: PreviewedAction[]): string[] {
  return actions
    .filter((action) => KEYWORD_RULES.has(action.rule))
    .flatMap((action) => {
      if (!action.withheld) {
        return nonEmpty(evidenceField(action, 'placements')) ||
          asksPossibleBrand(action.evidence)
          ? []
          : [`I6 live ${action.rule} ${action.keywordId} has no placement`];
      }
      return nonEmpty(evidenceField(action, 'blockedBy')) ||
        nonEmpty(evidenceField(action, 'heldBy'))
        ? []
        : [`I6 withheld ${action.rule} ${action.keywordId} names no reason`];
    });
}

const PLACED_WORD_SEPARATOR = /[ ,]/;

const strongWords = (listing: ListingCase): ReadonlySet<string> =>
  new Set(tokenize(`${listing.title} ${listing.subtitle ?? ''}`));

const keywordTextOf = (
  listing: ListingCase,
  action: PreviewedAction,
): string | undefined =>
  listing.keywords.find(
    (keyword) => caseKeywordId(keyword.text) === action.keywordId,
  )?.text;

function strayWords(
  placement: ActionPlacement,
  text: string,
  listed: ReadonlySet<string>,
): string[] {
  const content = new Set(contentWordsOf(text));
  return placement.words
    .split(PLACED_WORD_SEPARATOR)
    .filter(
      (word) =>
        word.length > 0 &&
        (!content.has(word) || listedFormOf(word, listed) !== null),
    );
}

export function placedWordsAreContent(
  listing: ListingCase,
  actions: PreviewedAction[],
): string[] {
  if (listing.store !== Store.APP_STORE) return [];
  const listed = strongWords(listing);
  return actions
    .filter((action) => KEYWORD_RULES.has(action.rule) && !action.withheld)
    .flatMap((action) => {
      const text = keywordTextOf(listing, action);
      const placements = evidenceField(action, 'placements') as
        ActionPlacement[] | undefined;
      if (text === undefined || placements === undefined) return [];
      return placements.flatMap((placement) =>
        strayWords(placement, text, listed).map(
          (word) =>
            `I8 ${action.rule} ${action.keywordId} advises ${word} in ${placement.field}`,
        ),
      );
    });
}

export function detectionIsStable(context: ActionContext, now: Date): string[] {
  const first = detectActions(context, now).map((action) => action.fingerprint);
  const second = detectActions(context, now).map(
    (action) => action.fingerprint,
  );
  return JSON.stringify(first) === JSON.stringify(second)
    ? []
    : ['I7 detecting twice gave different fingerprints'];
}

export function appliedAdviceFailures(
  listing: ListingCase,
  action: PreviewedAction,
  now: Date,
): string[] {
  const draft = draftFor(action, listing);
  if (!draft) return [];
  const before = contextOf(listing, now);
  const after = draftedContextOf(before, listing, draft);
  return [
    ...appliedActionResolves(action, after, now),
    ...noNewErrors(before, after),
    ...noLostCoverage(before, after),
  ];
}

export function invariantFailures(listing: ListingCase, now: Date): string[] {
  const context = contextOf(listing, now);
  const actions = detectActions(context, now);
  return [
    ...actions.flatMap((action) => appliedAdviceFailures(listing, action, now)),
    ...adviceSettles(listing, now),
    ...allAtOnceHolds(listing, now),
    ...everyKeywordActionPlaced(actions),
    ...placedWordsAreContent(listing, actions),
    ...detectionIsStable(context, now),
  ];
}
