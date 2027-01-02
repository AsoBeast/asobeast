import { isChangeTextField } from '@asobeast/shared';

const DAY_MS = 24 * 60 * 60 * 1000;
const NON_NEGATIVE_INT = /^\d+$/;

export const BACKFILL_WINDOW_BUFFER_DAYS = 2;

export interface BackfillGateState {
  latestSnapshotAt: Date | null;
  latestTextAt: Date | null;
  hasUnlinkedEventInWindow: boolean;
}

export interface SnapshotCandidate {
  id: string;
  capturedAt: Date;
  text: string | null;
}

export interface UnlinkedTextEvent {
  field: string;
  before: string | null;
  after: string | null;
  capturedAt: Date;
}

export interface PairedEventTexts {
  beforeText: string | null;
  afterText: string;
}

export function snapshotWindowStart(
  retentionSnapshotsDays: number,
  now: Date,
): Date | null {
  if (retentionSnapshotsDays === 0) {
    return null;
  }
  return new Date(
    now.getTime() -
      (retentionSnapshotsDays + BACKFILL_WINDOW_BUFFER_DAYS) * DAY_MS,
  );
}

export function shouldBackfillApp(state: BackfillGateState): boolean {
  if (state.latestSnapshotAt === null) {
    return false;
  }
  if (state.latestTextAt === null) {
    return true;
  }
  if (state.latestTextAt < state.latestSnapshotAt) {
    return true;
  }
  return state.hasUnlinkedEventInWindow;
}

export function parseStoredLength(value: string | null): number | null {
  if (value === null || !NON_NEGATIVE_INT.test(value)) {
    return null;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function matchesStoredLength(
  candidate: SnapshotCandidate | null,
  storedLength: string | null,
): candidate is SnapshotCandidate & { text: string } {
  const expected = parseStoredLength(storedLength);
  return (
    expected !== null &&
    candidate !== null &&
    candidate.text !== null &&
    candidate.text.length === expected
  );
}

export function pairEventSnapshots(
  event: UnlinkedTextEvent,
  afterCandidate: SnapshotCandidate | null,
  beforeCandidate: SnapshotCandidate | null,
): PairedEventTexts | null {
  if (!isChangeTextField(event.field)) {
    return null;
  }
  if (!matchesStoredLength(afterCandidate, event.after)) {
    return null;
  }
  const beforeText = matchesStoredLength(beforeCandidate, event.before)
    ? beforeCandidate.text
    : null;
  return {
    beforeText,
    afterText: afterCandidate.text,
  };
}
