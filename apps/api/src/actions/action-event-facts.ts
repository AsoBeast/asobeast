import type { ActionRule, ActionStatus } from '@asobeast/shared';
import { WAITING_STATUSES } from './action-writes';

export interface EventFacts {
  competitorAppId: string | null;
  changedAt: string | null;
  version: string | null;
  previousPosition: number | null;
  sampleReviewIds: string[];
}

export const NO_EVENT_FACTS: EventFacts = {
  competitorAppId: null,
  changedAt: null,
  version: null,
  previousPosition: null,
  sampleReviewIds: [],
};

export const EVENT_FACT_RULES: readonly ActionRule[] = [
  'competitor.investigate_overtake',
  'rank.investigate_drop',
  'reviews.investigate_theme',
  'reviews.reply_negative',
  'keyword.defend',
];

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const nonEmptyString = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null;

const positionOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) ? value : null;

const stringsOf = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];

const dayString = (value: unknown): string | null =>
  typeof value === 'string' && DAY_PATTERN.test(value) ? value : null;

export function eventFactsOf(evidence: unknown): EventFacts {
  if (!isRecord(evidence)) return NO_EVENT_FACTS;
  return {
    competitorAppId: nonEmptyString(evidence.competitorAppId),
    changedAt: dayString(evidence.changedAt),
    version: nonEmptyString(evidence.version),
    previousPosition: positionOf(evidence.previousPosition),
    sampleReviewIds: stringsOf(evidence.sampleReviewIds),
  };
}

export interface StoredStatus {
  id: string;
  rule: string;
  status: string;
}

const waits = (row: StoredStatus): boolean =>
  WAITING_STATUSES.has(row.status as ActionStatus);

export const keepsEventFacts = (row: StoredStatus): boolean =>
  (row.status === 'DONE' || waits(row)) &&
  (EVENT_FACT_RULES as readonly string[]).includes(row.rule);

const DONE_EVIDENCE_RULES: ReadonlySet<string> = new Set([
  'metadata.fix_lint',
  'audit.fix_factor',
]);

const confirmsFromEvidence = (row: StoredStatus): boolean =>
  row.status === 'DONE' && DONE_EVIDENCE_RULES.has(row.rule);

export const readsStoredEvidence = (row: StoredStatus): boolean =>
  waits(row) || keepsEventFacts(row) || confirmsFromEvidence(row);
