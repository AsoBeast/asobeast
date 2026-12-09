import type { ActionRule } from '@asobeast/shared';

export interface EventFacts {
  competitorAppId: string | null;
}

export const NO_EVENT_FACTS: EventFacts = { competitorAppId: null };

export const EVENT_FACT_RULES: readonly ActionRule[] = [
  'competitor.investigate_overtake',
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const nonEmptyString = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null;

export function eventFactsOf(evidence: unknown): EventFacts {
  if (!isRecord(evidence)) return NO_EVENT_FACTS;
  return { competitorAppId: nonEmptyString(evidence.competitorAppId) };
}
