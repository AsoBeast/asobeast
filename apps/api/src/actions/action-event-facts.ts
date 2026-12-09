import type { ActionRule } from '@asobeast/shared';

export interface EventFacts {
  competitorAppId: string | null;
  changedAt: string | null;
  version: string | null;
}

export const NO_EVENT_FACTS: EventFacts = {
  competitorAppId: null,
  changedAt: null,
  version: null,
};

export const EVENT_FACT_RULES: readonly ActionRule[] = [
  'competitor.investigate_overtake',
  'rank.investigate_drop',
  'reviews.investigate_theme',
];

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const nonEmptyString = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null;

const dayString = (value: unknown): string | null =>
  typeof value === 'string' && DAY_PATTERN.test(value) ? value : null;

export function eventFactsOf(evidence: unknown): EventFacts {
  if (!isRecord(evidence)) return NO_EVENT_FACTS;
  return {
    competitorAppId: nonEmptyString(evidence.competitorAppId),
    changedAt: dayString(evidence.changedAt),
    version: nonEmptyString(evidence.version),
  };
}
