import { KeywordPruneEvidence, TrackedKeywordItem } from '@asobeast/shared';
import type {
  ActionContext,
  ActionContextApp,
  ActionRankingDay,
} from '../action-context';
import { NO_TERMS } from '../action-impact';
import type { ActionDetector, DetectedAction } from '../action-rule';
import { heldFirstWithin } from './held-first-within';
import { detectKeywordAddUncovered } from './keyword-add-uncovered';

export const PRUNE_MIN_OBSERVED_DAYS = 30;
export const PRUNE_MAX_RANKED_RATIO = 0.05;
export const PRUNE_RECENT_CHECKS = 3;
export const PRUNE_MAX_VOLUME = 20;
export const PRUNE_MAX_RELEVANCE = 50;
export const PRUNE_UTILIZATION_FLOOR = 0.5;
export const PRUNE_KEYWORD_FLOOR = 50;
export const PRUNE_MAX_PER_APP = 5;
export const PRUNE_DAILY_REQUESTS_SAVED = 1;

interface PruneHistory {
  checkedDays: number;
  rankedDays: number;
  bestPosition: number | null;
  rankedLately: boolean;
  checkedDepth: number | null;
}

function summarize(days: ActionRankingDay[]): PruneHistory {
  let rankedDays = 0;
  let bestPosition: number | null = null;
  for (const day of days) {
    if (day.position === null) continue;
    rankedDays += 1;
    if (bestPosition === null || day.position < bestPosition) {
      bestPosition = day.position;
    }
  }
  return {
    checkedDays: days.length,
    rankedDays,
    bestPosition,
    rankedLately: days
      .slice(-PRUNE_RECENT_CHECKS)
      .some((day) => day.position !== null),
    checkedDepth: shallowestDepth(days),
  };
}

function shallowestDepth(days: ActionRankingDay[]): number | null {
  const depths = days.flatMap((day) =>
    day.depth === undefined ? [] : [day.depth],
  );
  return depths.length === 0 ? null : Math.min(...depths);
}

function eligible(keyword: TrackedKeywordItem): boolean {
  return (
    keyword.active &&
    keyword.volume !== null &&
    keyword.volume < PRUNE_MAX_VOLUME &&
    keyword.relevance !== null &&
    keyword.relevance <= PRUNE_MAX_RELEVANCE
  );
}

function pruningWouldHelp(app: ActionContextApp, utilization: number): boolean {
  if (utilization >= PRUNE_UTILIZATION_FLOOR) return true;
  const active = app.trackedKeywords.filter((keyword) => keyword.active).length;
  return active > PRUNE_KEYWORD_FLOOR;
}

function pruneEvidence(
  keyword: TrackedKeywordItem,
  history: PruneHistory,
): KeywordPruneEvidence {
  return {
    rule: 'keyword.prune',
    observedDays: history.checkedDays,
    checkedDays: history.checkedDays,
    rankedDays: history.rankedDays,
    bestPosition: history.bestPosition,
    volume: keyword.volume,
    traffic: keyword.traffic,
    relevance: keyword.relevance,
    dailyRequestsSaved: PRUNE_DAILY_REQUESTS_SAVED,
    ...(history.checkedDepth === null
      ? {}
      : { checkedDepth: history.checkedDepth }),
  };
}

const pruneSubject = (app: ActionContextApp, keyword: TrackedKeywordItem) => ({
  rule: 'keyword.prune' as const,
  appId: app.id,
  store: app.store,
  country: keyword.country,
  keywordId: keyword.keywordId,
  discriminator: null,
});

function detectForApp(
  app: ActionContextApp,
  utilization: number,
  claimed: Set<string>,
): DetectedAction[] {
  if (!pruningWouldHelp(app, utilization)) return [];

  const live: DetectedAction[] = [];
  const thin: DetectedAction[] = [];
  for (const keyword of app.trackedKeywords) {
    if (claimed.has(`${app.id}:${keyword.keywordId}`)) continue;
    if (!eligible(keyword)) continue;

    const history = summarize(
      app.rankingDaysByKeyword.get(keyword.keywordId) ?? [],
    );
    if (history.rankedLately) continue;
    if (history.checkedDays < PRUNE_MIN_OBSERVED_DAYS) {
      thin.push({
        ...pruneSubject(app, keyword),
        terms: NO_TERMS,
        evidence: pruneEvidence(keyword, history),
        withheld: true,
      });
      continue;
    }
    if (history.rankedDays / history.checkedDays > PRUNE_MAX_RANKED_RATIO)
      continue;

    live.push({
      ...pruneSubject(app, keyword),
      terms: {
        reach: utilization,
        severity: 1 - history.rankedDays / history.checkedDays,
        confidence: history.checkedDays / PRUNE_MIN_OBSERVED_DAYS,
      },
      evidence: pruneEvidence(keyword, history),
    });
  }

  return [
    ...heldFirstWithin(
      live.sort(
        (left, right) =>
          right.terms.severity - left.terms.severity ||
          (left.keywordId ?? '').localeCompare(right.keywordId ?? ''),
      ),
      app.heldCappedFingerprints,
      PRUNE_MAX_PER_APP,
    ),
    ...thin,
  ];
}

export function detectKeywordPrune(
  context: ActionContext,
  now: Date,
): DetectedAction[] {
  const claimed = new Set(
    detectKeywordAddUncovered(context, now)
      .filter(
        (detection) => !detection.withheld && detection.keywordId !== null,
      )
      .map((detection) => `${detection.appId}:${detection.keywordId}`),
  );
  const utilization = context.budget.utilization;
  return context.apps.flatMap((app) => detectForApp(app, utilization, claimed));
}

export const keywordPruneDetector: ActionDetector = {
  rule: 'keyword.prune',
  detect: (context, now) => detectKeywordPrune(context, now),
};
