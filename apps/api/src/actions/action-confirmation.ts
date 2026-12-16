import { type ActionRule, isActionRule, SERP_DEPTH } from '@asobeast/shared';
import { placementPurpose } from '../metadata/keyword-placements';
import { STORE_TRANSLATION } from '../metadata/listing-field-audits';
import type { ActionContextApp } from './action-context';
import { appListings } from './action-market-metadata';
import type { ScopedSubject } from './action-scope';
import { LINT_ACTION_SEVERITY } from './rules/metadata-fix-lint';
import { withinWindow } from './rules/window';
import { lintFieldIn } from './unread-listing';

const FRESH_CHECK_DAYS = 2;

type FixProof = (
  app: ActionContextApp,
  subject: ScopedSubject,
  now: Date,
) => boolean;

const listingOf = (app: ActionContextApp, subject: ScopedSubject) =>
  appListings(app).find((market) => market.country === subject.country);

const coverageOf = (app: ActionContextApp, subject: ScopedSubject) =>
  listingOf(app, subject)?.coverage.find(
    (row) => row.keywordId === subject.keywordId,
  );

function ranksWithin(
  app: ActionContextApp,
  subject: ScopedSubject,
  now: Date,
  target: number,
): boolean {
  const [latest] = withinWindow(
    app.rankingDaysByKeyword.get(subject.keywordId ?? '') ?? [],
    now,
    FRESH_CHECK_DAYS,
  ).sort((left, right) => right.date.localeCompare(left.date));
  const position = latest?.position ?? null;
  return position !== null && position <= target;
}

const reachedTopTenOrStrongField: FixProof = (app, subject, now) => {
  const row = coverageOf(app, subject);
  return (
    ranksWithin(app, subject, now, SERP_DEPTH) ||
    (row !== undefined && placementPurpose(row, app.store) === null)
  );
};

const backAtItsPosition: FixProof = (app, subject, now) =>
  ranksWithin(app, subject, now, subject.facts?.previousPosition ?? SERP_DEPTH);

const heldByTheListing: FixProof = (app, subject) =>
  coverageOf(app, subject)?.uncovered === false;

const fieldShowsNoError: FixProof = (app, subject) => {
  const field = lintFieldIn(subject);
  return (listingOf(app, subject)?.fields ?? [])
    .filter((audit) => field === null || audit.field === field)
    .every(({ issues }) =>
      issues.every(
        ({ rule, severity }) =>
          severity !== LINT_ACTION_SEVERITY && rule !== STORE_TRANSLATION,
      ),
    );
};

const everyNamedReviewReplied: FixProof = (app, subject) => {
  const named = subject.facts?.sampleReviewIds ?? [];
  const replied = new Set(
    app.reviews
      .filter((review) => review.repliedAt !== null)
      .map((review) => review.id),
  );
  return named.length > 0 && named.every((id) => replied.has(id));
};

const FIX_PROOFS: Readonly<Partial<Record<ActionRule, FixProof>>> = {
  'keyword.add_uncovered': heldByTheListing,
  'keyword.push_to_top10': reachedTopTenOrStrongField,
  'keyword.defend': backAtItsPosition,
  'metadata.fix_lint': fieldShowsNoError,
  'reviews.reply_negative': everyNamedReviewReplied,
  'reviews.investigate_theme': () => false,
};

export function showsFixed(
  app: ActionContextApp,
  subject: ScopedSubject,
  now: Date,
): boolean {
  const proof = isActionRule(subject.rule)
    ? FIX_PROOFS[subject.rule]
    : undefined;
  return proof?.(app, subject, now) ?? true;
}
