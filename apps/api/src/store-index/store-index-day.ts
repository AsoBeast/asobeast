import { isMoved, keywordBaseline, KeywordBaseline } from './keyword-baseline';
import { rankBiasedDistance, topOf } from './rank-biased-overlap';
import {
  MIN_BASELINED_KEYWORDS,
  MIN_COVERAGE,
  MIN_LIST_LENGTH,
  StoreIndexSkip,
} from './store-index-method';

export interface KeywordPair {
  yesterday: readonly string[];
  today: readonly string[];
  baseline: readonly number[];
  inherited: boolean;
  gapHours: number;
}

export interface IndexDayInput {
  expected: number;
  checked: number;
  sourceChanged: boolean;
  pairs: readonly KeywordPair[];
}

export interface StoreIndexFigures {
  value: number | null;
  shareAbove80: number | null;
  leadingAppShare: number | null;
  valueWithoutLeadingApp: number | null;
  sourceShift: number | null;
  meanDistance: number | null;
  medianGapHours: number | null;
  expected: number;
  checked: number;
  scored: number;
  shortLists: number;
  baselined: number;
  inherited: number;
  skipped: StoreIndexSkip | null;
}

interface ScoredPair {
  yesterday: string[];
  today: string[];
  distance: number;
  gapHours: number;
  inherited: boolean;
  baseline: KeywordBaseline | null;
}

interface BaselinedPair extends ScoredPair {
  baseline: KeywordBaseline;
}

type IndexFigures = Pick<
  StoreIndexFigures,
  'value' | 'shareAbove80' | 'leadingAppShare' | 'valueWithoutLeadingApp'
>;

const NO_INDEX: IndexFigures = {
  value: null,
  shareAbove80: null,
  leadingAppShare: null,
  valueWithoutLeadingApp: null,
};

const toPoints = (share: number): number => Math.round(share * 100) / 100;

const mean = (values: readonly number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function scorePair(pair: KeywordPair): ScoredPair | null {
  const yesterday = topOf(pair.yesterday);
  const today = topOf(pair.today);
  if (yesterday.length < MIN_LIST_LENGTH || today.length < MIN_LIST_LENGTH) {
    return null;
  }
  return {
    yesterday,
    today,
    distance: rankBiasedDistance(yesterday, today),
    gapHours: pair.gapHours,
    inherited: pair.inherited,
    baseline: keywordBaseline(pair.baseline),
  };
}

const isScored = (pair: ScoredPair | null): pair is ScoredPair => pair !== null;

const hasBaseline = (pair: ScoredPair): pair is BaselinedPair =>
  pair.baseline !== null;

const pastP90 = (pair: BaselinedPair, distance = pair.distance): boolean =>
  isMoved(distance, pair.baseline.p90);

const pastP80 = (pair: BaselinedPair): boolean =>
  isMoved(pair.distance, pair.baseline.p80);

const movedShare = (
  pairs: readonly BaselinedPair[],
  isPairMoved: (pair: BaselinedPair) => boolean,
): number => (100 * pairs.filter(isPairMoved).length) / pairs.length;

function changedApps(pair: ScoredPair): string[] {
  const before = new Set(pair.yesterday);
  const after = new Set(pair.today);
  return [
    ...pair.yesterday.filter((app) => !after.has(app)),
    ...pair.today.filter((app) => !before.has(app)),
  ];
}

function mostChangedApp(moved: readonly BaselinedPair[]): string | undefined {
  const counts = new Map<string, number>();
  for (const app of moved.flatMap(changedApps)) {
    counts.set(app, (counts.get(app) ?? 0) + 1);
  }
  const ranked = [...counts].sort(
    ([appA, countA], [appB, countB]) =>
      countB - countA || (appA < appB ? -1 : 1),
  );
  return ranked[0]?.[0];
}

function leadingApp(
  baselined: readonly BaselinedPair[],
  value: number,
): Pick<IndexFigures, 'leadingAppShare' | 'valueWithoutLeadingApp'> {
  const moved = baselined.filter((pair) => pastP90(pair));
  if (moved.length === 0) {
    return { leadingAppShare: null, valueWithoutLeadingApp: value };
  }
  const app = mostChangedApp(moved);
  if (app === undefined) {
    return { leadingAppShare: 0, valueWithoutLeadingApp: value };
  }
  const without = (list: readonly string[]): string[] =>
    list.filter((entry) => entry !== app);
  const touched = moved.filter((pair) => changedApps(pair).includes(app));
  return {
    leadingAppShare: toPoints((100 * touched.length) / moved.length),
    valueWithoutLeadingApp: toPoints(
      movedShare(baselined, (pair) =>
        pastP90(
          pair,
          rankBiasedDistance(without(pair.yesterday), without(pair.today)),
        ),
      ),
    ),
  };
}

function indexFigures(baselined: readonly BaselinedPair[]): IndexFigures {
  const value = toPoints(movedShare(baselined, (pair) => pastP90(pair)));
  return {
    value,
    shareAbove80: toPoints(movedShare(baselined, pastP80)),
    ...leadingApp(baselined, value),
  };
}

function skipOf(
  input: IndexDayInput,
  baselined: number,
): StoreIndexSkip | null {
  if (input.sourceChanged) return 'source-change';
  if (input.expected === 0 || input.checked / input.expected < MIN_COVERAGE) {
    return 'partial';
  }
  if (baselined < MIN_BASELINED_KEYWORDS) return 'thin';
  return null;
}

const sourceShiftOf = (baselined: readonly BaselinedPair[]): number | null =>
  baselined.length === 0
    ? null
    : toPoints(movedShare(baselined, (pair) => pastP90(pair)));

function rawFigures(
  scored: readonly ScoredPair[],
): Pick<StoreIndexFigures, 'meanDistance' | 'medianGapHours'> {
  if (scored.length === 0) return { meanDistance: null, medianGapHours: null };
  return {
    meanDistance: toPoints(100 * mean(scored.map((pair) => pair.distance))),
    medianGapHours: toPoints(median(scored.map((pair) => pair.gapHours))),
  };
}

export function indexDay(input: IndexDayInput): StoreIndexFigures {
  const scored = input.pairs.map(scorePair).filter(isScored);
  const baselined = scored.filter(hasBaseline);
  const skipped = skipOf(input, baselined.length);
  return {
    ...(skipped === null ? indexFigures(baselined) : NO_INDEX),
    sourceShift: skipped === 'source-change' ? sourceShiftOf(baselined) : null,
    ...rawFigures(scored),
    expected: input.expected,
    checked: input.checked,
    scored: scored.length,
    shortLists: input.pairs.length - scored.length,
    baselined: baselined.length,
    inherited: baselined.filter((pair) => pair.inherited).length,
    skipped,
  };
}
