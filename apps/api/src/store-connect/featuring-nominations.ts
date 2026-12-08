import type { AscNomination, AscNominationState } from './asc-listing-api';

export const NOMINATION_STATES: readonly AscNominationState[] = [
  'DRAFT',
  'SUBMITTED',
];

const NOMINATION_COUNT_OF: Record<AscNominationState, 'draft' | 'submitted'> = {
  DRAFT: 'draft',
  SUBMITTED: 'submitted',
};

export interface NominationCounts {
  draft: number;
  submitted: number;
  submittedDate: Date | null;
  publishStartDate: Date | null;
  publishEndDate: Date | null;
}

const emptyCounts = (): NominationCounts => ({
  draft: 0,
  submitted: 0,
  submittedDate: null,
  publishStartDate: null,
  publishEndDate: null,
});

const submittedAtOf = (nomination: AscNomination): number =>
  nomination.submittedDate === null
    ? 0
    : Date.parse(nomination.submittedDate) || 0;

const publishStartOf = (nomination: AscNomination): number =>
  nomination.publishStartDate === null
    ? 0
    : Date.parse(nomination.publishStartDate) || 0;

const windowEndOf = (nomination: AscNomination): number | null => {
  if (nomination.publishEndDate === null) {
    return null;
  }
  const parsed = Date.parse(nomination.publishEndDate);
  return Number.isNaN(parsed) ? null : parsed;
};

interface StoredWindow {
  submittedDate: Date | null;
  publishStartDate: Date | null;
  publishEndDate: Date | null;
}

const storedWindow = (
  nominations: AscNomination[],
  now: Date,
): StoredWindow | null => {
  const submitted = nominations.filter(
    (nomination) => nomination.state === 'SUBMITTED',
  );
  if (submitted.length === 0) {
    return null;
  }
  const running = submitted.filter((nomination) => {
    const end = windowEndOf(nomination);
    return end === null || end > now.getTime();
  });
  const pool =
    running.length > 0
      ? running.sort(
          (left, right) => publishStartOf(right) - publishStartOf(left),
        )
      : submitted.sort(
          (left, right) => submittedAtOf(right) - submittedAtOf(left),
        );
  const selected = pool[0] ?? null;
  const ends = pool.map(windowEndOf);
  const latestEnd = ends.every((end): end is number => end !== null)
    ? Math.max(...ends)
    : null;
  return {
    submittedDate: asDate(selected?.submittedDate ?? null),
    publishStartDate: asDate(selected?.publishStartDate ?? null),
    publishEndDate: latestEnd === null ? null : new Date(latestEnd),
  };
};

const asDate = (value: string | null): Date | null => {
  const parsed = value === null ? NaN : Date.parse(value);
  return Number.isNaN(parsed) ? null : new Date(parsed);
};

export const nominationData = (counts: NominationCounts) => ({
  draftNominations: counts.draft,
  submittedNominations: counts.submitted,
  submittedDate: counts.submittedDate,
  publishStartDate: counts.publishStartDate,
  publishEndDate: counts.publishEndDate,
});

export const countNominations = (
  nominations: AscNomination[],
  now: Date,
): NominationCounts => {
  const counts = emptyCounts();
  for (const state of NOMINATION_STATES) {
    counts[NOMINATION_COUNT_OF[state]] = nominations.filter(
      (nomination) => nomination.state === state,
    ).length;
  }
  const stored = storedWindow(nominations, now);
  counts.submittedDate = stored?.submittedDate ?? null;
  counts.publishStartDate = stored?.publishStartDate ?? null;
  counts.publishEndDate = stored?.publishEndDate ?? null;
  return counts;
};
