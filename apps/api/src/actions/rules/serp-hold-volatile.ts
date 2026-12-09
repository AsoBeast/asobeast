import {
  ActionRule,
  SerpHoldVolatileEvidence,
  TrackedKeywordItem,
} from '@asobeast/shared';
import type { ActionContext, ActionContextApp } from '../action-context';
import { NO_TERMS } from '../action-impact';
import type { ActionDetector, DetectedAction } from '../action-rule';
import { detectKeywordDefend } from './keyword-defend';
import { withinWindow } from './window';
import { detectRankInvestigateDrop } from './rank-investigate-drop';
import {
  isVolatile,
  VOLATILITY_MIN_OBSERVED_DAYS,
  VOLATILITY_WINDOW_DAYS,
} from './serp-volatility';

export {
  VOLATILITY_MIN_OBSERVED_DAYS,
  VOLATILITY_THRESHOLD,
  VOLATILITY_WINDOW_DAYS,
} from './serp-volatility';

type DampableDetector = (context: ActionContext, now: Date) => DetectedAction[];

const DAMPABLE_DETECTORS: readonly DampableDetector[] = [
  detectKeywordDefend,
  detectRankInvestigateDrop,
];

interface DampedKeyword {
  rules: ActionRule[];
  reach: number;
  yourPosition: number | null;
}

function record(
  damped: Map<string, DampedKeyword>,
  key: string,
  entry: DampedKeyword,
): void {
  const existing = damped.get(key);
  if (!existing) {
    damped.set(key, entry);
    return;
  }
  for (const rule of entry.rules) {
    if (!existing.rules.includes(rule)) existing.rules.push(rule);
  }
  existing.reach = Math.max(existing.reach, entry.reach);
  existing.yourPosition = existing.yourPosition ?? entry.yourPosition;
}

function volatileKeywordIds(
  context: ActionContext,
  appId: string,
  country: string,
): string[] {
  const app = context.apps.find((candidate) => candidate.id === appId);
  if (!app) return [];
  return app.trackedKeywords
    .filter(
      (keyword) =>
        keyword.country === country &&
        isVolatile(app.volatilityByKeyword.get(keyword.keywordId) ?? null),
    )
    .map((keyword) => keyword.keywordId);
}

function collectDamped(
  context: ActionContext,
  now: Date,
): Map<string, DampedKeyword> {
  const damped = new Map<string, DampedKeyword>();
  for (const detect of DAMPABLE_DETECTORS) {
    for (const detection of detect(context, now)) {
      if (detection.withheld || detection.dampenedBy !== 'serp.hold_volatile') {
        continue;
      }
      const entry: DampedKeyword = {
        rules: [detection.rule],
        reach: detection.terms.reach,
        yourPosition:
          detection.evidence.rule === 'keyword.defend'
            ? detection.evidence.yourPosition
            : null,
      };
      const keywordIds =
        detection.keywordId === null
          ? volatileKeywordIds(context, detection.appId, detection.country)
          : [detection.keywordId];
      for (const keywordId of keywordIds) {
        record(damped, `${detection.appId}~${keywordId}`, { ...entry });
      }
    }
  }
  return damped;
}

function observedDaysOf(
  app: ActionContextApp,
  keywordId: string,
  now: Date,
): number {
  return new Set(
    withinWindow(
      app.serpDaysByKeyword.get(keywordId) ?? [],
      now,
      VOLATILITY_WINDOW_DAYS,
    ).map((day) => day.date),
  ).size;
}

function holdDetection(
  app: ActionContextApp,
  keyword: TrackedKeywordItem,
  evidence: SerpHoldVolatileEvidence,
): DetectedAction {
  return {
    rule: 'serp.hold_volatile',
    appId: app.id,
    store: app.store,
    country: keyword.country,
    keywordId: keyword.keywordId,
    discriminator: null,
    terms: NO_TERMS,
    evidence,
  };
}

function heldHold(
  app: ActionContextApp,
  keyword: TrackedKeywordItem,
  entry: DampedKeyword | undefined,
  observedDays: number,
): DetectedAction {
  return {
    ...holdDetection(app, keyword, {
      rule: 'serp.hold_volatile',
      volatility: app.volatilityByKeyword.get(keyword.keywordId) ?? 0,
      windowDays: VOLATILITY_WINDOW_DAYS,
      observedDays,
      yourPosition: entry?.yourPosition ?? null,
      dampenedRules: [...(entry?.rules ?? [])].sort(),
    }),
    withheld: true,
  };
}

function detectForKeyword(
  app: ActionContextApp,
  keyword: TrackedKeywordItem,
  damped: Map<string, DampedKeyword>,
  now: Date,
): DetectedAction | null {
  const entry = damped.get(`${app.id}~${keyword.keywordId}`);
  if (!entry && !keyword.active) return null;
  const observedDays = observedDaysOf(app, keyword.keywordId, now);
  if (observedDays < VOLATILITY_MIN_OBSERVED_DAYS) {
    return keyword.active ? heldHold(app, keyword, entry, observedDays) : null;
  }
  if (!entry) return null;

  const volatility = app.volatilityByKeyword.get(keyword.keywordId) ?? null;
  if (!isVolatile(volatility) || volatility === null) return null;

  return {
    ...holdDetection(app, keyword, {
      rule: 'serp.hold_volatile',
      volatility,
      windowDays: VOLATILITY_WINDOW_DAYS,
      observedDays,
      yourPosition: entry.yourPosition,
      dampenedRules: [...entry.rules].sort(),
    }),
    terms: {
      reach: entry.reach,
      severity: volatility / 100,
      confidence: observedDays / VOLATILITY_WINDOW_DAYS,
    },
  };
}

export function detectSerpHoldVolatile(
  context: ActionContext,
  now: Date,
): DetectedAction[] {
  const damped = collectDamped(context, now);
  return context.apps.flatMap((app) =>
    app.trackedKeywords
      .map((keyword) => detectForKeyword(app, keyword, damped, now))
      .filter((detection): detection is DetectedAction => detection !== null),
  );
}

export const serpHoldVolatileDetector: ActionDetector = {
  rule: 'serp.hold_volatile',
  detect: detectSerpHoldVolatile,
};
