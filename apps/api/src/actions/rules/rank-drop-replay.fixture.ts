import type {
  ActionPriority,
  RankInvestigateDropEvidence,
  RankInvestigateUnexplainedDropEvidence,
  Store,
  TrackedKeywordItem,
} from '@asobeast/shared';
import type { AnchorsByFingerprint } from '../action-anchors';
import type { ActionChangeEvent, ActionContextApp } from '../action-context';
import type { DetectedAction } from '../action-rule';
import { scoreDetection } from '../detections';
import { heldKeywords } from './held-keywords';
import { detectRankInvestigateDrop } from './rank-investigate-drop';
import { detectRankInvestigateUnexplainedDrop } from './rank-investigate-unexplained-drop';
import {
  actionContext,
  contextApp,
  rankedSeries,
} from './rule-context.fixture';

const FALL_DAY = Date.UTC(2026, 6, 1);
const HISTORY_DAYS = 34;

export const KEYWORDS = Array.from(
  { length: 10 },
  (_, index) => `kw_${index + 1}`,
);

export type PositionOn = (
  dropDay: number,
  keywordId: string,
) => number | null | undefined;

export interface Scenario {
  positionOn: PositionOn;
  runs: readonly number[];
  keywords?: readonly string[];
  onDay?: (app: ActionContextApp, dropDay: number) => ActionContextApp;
  changedOn?: readonly number[];
  searchChangedOn?: number;
}

export const dateOf = (dropDay: number): string =>
  new Date(FALL_DAY + (dropDay - 1) * 86_400_000).toISOString().slice(0, 10);

export const daysFrom = (first: number, last: number): number[] =>
  Array.from({ length: last - first + 1 }, (_, index) => first + index);

export const titleChangedOn = (dropDay: number): ActionChangeEvent => ({
  field: 'title',
  capturedAt: new Date(`${dateOf(dropDay)}T01:00:00.000Z`),
  country: 'us',
});

const withKeywords = (
  app: ActionContextApp,
  change: (keywords: TrackedKeywordItem[]) => TrackedKeywordItem[],
): ActionContextApp => ({
  ...app,
  trackedKeywords: change(app.trackedKeywords),
  keywordsByCountry: new Map([['us', change(app.trackedKeywords)]]),
});

export const paused =
  (
    keywordIds: readonly string[],
    fromDay: number,
    untilDay = Number.POSITIVE_INFINITY,
  ): Scenario['onDay'] =>
  (app, dropDay) =>
    dropDay < fromDay || dropDay >= untilDay
      ? app
      : withKeywords(app, (keywords) =>
          keywords.map((keyword) =>
            keywordIds.includes(keyword.keywordId)
              ? { ...keyword, active: false }
              : keyword,
          ),
        );

export const removed =
  (keywordIds: readonly string[], fromDay: number): Scenario['onDay'] =>
  (app, dropDay) =>
    dropDay < fromDay
      ? app
      : withKeywords(app, (keywords) =>
          keywords.filter(({ keywordId }) => !keywordIds.includes(keywordId)),
        );

const appOn = (
  {
    positionOn,
    keywords = KEYWORDS,
    onDay = (app) => app,
    changedOn = [],
  }: Scenario,
  dropDay: number,
  anchors: AnchorsByFingerprint,
): ActionContextApp =>
  onDay(
    contextApp({
      ...rankedSeries(
        'us',
        Object.fromEntries(
          keywords.map((keywordId) => [
            keywordId,
            Array.from({ length: HISTORY_DAYS + 1 }, (_, index) =>
              positionOn(dropDay - HISTORY_DAYS + index, keywordId),
            ),
          ]),
        ),
        dateOf(dropDay - HISTORY_DAYS),
      ),
      changeEvents: changedOn
        .filter((changedDay) => changedDay <= dropDay)
        .map(titleChangedOn),
      anchors,
    }),
    dropDay,
  );

const searchChanges = (
  { searchChangedOn }: Scenario,
  dropDay: number,
): ReadonlyMap<Store, readonly Date[]> =>
  searchChangedOn === undefined || dropDay < searchChangedOn
    ? new Map()
    : new Map([
        ['APP_STORE', [new Date(`${dateOf(searchChangedOn)}T01:00:00.000Z`)]],
      ]);

export const runOn = (
  scenario: Scenario,
  dropDay: number,
  anchors: AnchorsByFingerprint,
) => {
  const now = new Date(`${dateOf(dropDay)}T03:00:00.000Z`);
  const context = actionContext([appOn(scenario, dropDay, anchors)], {
    searchRevisionChanges: searchChanges(scenario, dropDay),
  });
  return {
    afterChange: detectRankInvestigateDrop(context, now),
    unexplained: detectRankInvestigateUnexplainedDrop(context, now),
    holds: [...heldKeywords(context, now).keys()].map(
      (key) => key.split(':')[2],
    ),
  };
};

type DropEvidence =
  RankInvestigateDropEvidence | RankInvestigateUnexplainedDropEvidence;

function dropEvidenceOf({ evidence }: DetectedAction): DropEvidence {
  if (
    evidence.rule !== 'rank.investigate_drop' &&
    evidence.rule !== 'rank.investigate_unexplained_drop'
  ) {
    throw new Error(`${evidence.rule} is not a rank drop rule`);
  }
  return evidence;
}

export interface ShownAction {
  rule: DetectedAction['rule'];
  reported: 'live' | 'held' | 'missed';
  points: number | null;
  impact: number;
  priority: ActionPriority;
  named: string[];
}

interface StoredRow extends ShownAction {
  evidence: DropEvidence;
  since: string;
}

function shownBy(detection: DetectedAction, today: string): StoredRow {
  const { impact, priority } = scoreDetection(detection);
  const evidence = dropEvidenceOf(detection);
  return {
    rule: detection.rule,
    reported: 'live',
    points: evidence.visibilityDelta,
    impact,
    priority,
    named: evidence.droppedKeywords.map(({ keywordId }) => keywordId),
    evidence,
    since: ('since' in evidence ? evidence.since : undefined) ?? today,
  };
}

export interface Replay {
  opened: { rule: DetectedAction['rule']; day: number }[];
  days: ShownAction[][];
  rows: AnchorsByFingerprint;
}

export function replay(scenario: Scenario): Replay {
  const rows = new Map<string, StoredRow>();
  const opened: Replay['opened'] = [];
  const days = scenario.runs.map((dropDay) => {
    const { afterChange, unexplained } = runOn(scenario, dropDay, rows);
    const detections = new Map(
      [...afterChange, ...unexplained].map((detection) => [
        scoreDetection(detection).fingerprint,
        detection,
      ]),
    );
    for (const [fingerprint, row] of rows) {
      if (detections.has(fingerprint)) continue;
      if (row.reported === 'missed') rows.delete(fingerprint);
      else rows.set(fingerprint, { ...row, reported: 'missed' });
    }
    for (const [fingerprint, detection] of detections) {
      const stored = rows.get(fingerprint);
      if (detection.withheld) {
        if (stored) rows.set(fingerprint, { ...stored, reported: 'held' });
        continue;
      }
      if (!stored) opened.push({ rule: detection.rule, day: dropDay });
      rows.set(fingerprint, shownBy(detection, dateOf(dropDay)));
    }
    return [...rows.values()].map(
      ({ rule, reported, points, impact, priority, named }) => ({
        rule,
        reported,
        points,
        impact,
        priority,
        named,
      }),
    );
  });
  return { opened, days, rows };
}
