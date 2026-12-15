import {
  addUtcDays,
  type FunnelSignal,
  type FunnelSpike,
} from '@asobeast/shared';
import { medianDeviation, medianOf } from '../common/statistics';

export const SPIKE_BASELINE_DAYS = 28;
export const SPIKE_MIN_BASELINE_DAYS = 21;
export const SPIKE_MIN_SCORE = 4;
export const SPIKE_MIN_FACTOR = 2;
export const SPIKE_MIN_BROWSE = 50;
export const SPIKE_MIN_GETS = 20;
export const NEW_MARKET_QUIET_DAYS = 90;
export const NEW_MARKET_MIN = 20;
export const SPIKE_QUIET_DAYS = 7;
const SPIKE_HISTORY_DAYS = SPIKE_BASELINE_DAYS - 1 + NEW_MARKET_QUIET_DAYS;
export const SPIKE_LOOKBACK_DAYS = SPIKE_BASELINE_DAYS + SPIKE_HISTORY_DAYS;
export const STARTING_SPIKE_LOOKBACK_DAYS =
  SPIKE_QUIET_DAYS + SPIKE_HISTORY_DAYS;

const DEVIATIONS_PER_MAD = 1.4826;

export interface FunnelSeriesDay {
  browse: number | null;
  gets: number;
  activity: number;
}

export interface SpikeSeries {
  days: ReadonlyMap<string, FunnelSeriesDay>;
  reported: ReadonlySet<string>;
  firstDate: string;
  country: string | null;
}

export interface DaySpike {
  signal: FunnelSignal;
  value: number;
  usual: number;
}

export type ScopeSpike = DaySpike & Pick<SpikeSeries, 'country'>;

const daysBefore = (date: string, count: number): string[] =>
  Array.from({ length: count }, (_, back) => addUtcDays(date, -(back + 1)));

function jumpOf(
  signal: FunnelSignal,
  value: number,
  minimum: number,
  baseline: readonly number[],
): DaySpike[] {
  const usual = medianOf(baseline);
  const spread = Math.max(
    DEVIATIONS_PER_MAD * medianDeviation(baseline),
    Math.sqrt(Math.max(usual, 1)),
  );
  const jumped =
    value >= minimum &&
    value >= SPIKE_MIN_FACTOR * usual &&
    (value - usual) / spread >= SPIKE_MIN_SCORE;
  return jumped ? [{ signal, value, usual }] : [];
}

function isNewMarket(
  { days, firstDate, country }: SpikeSeries,
  date: string,
): boolean {
  return (
    country !== null &&
    (days.get(date)?.activity ?? 0) >= NEW_MARKET_MIN &&
    firstDate <= addUtcDays(date, -NEW_MARKET_QUIET_DAYS) &&
    daysBefore(date, NEW_MARKET_QUIET_DAYS).every(
      (earlier) => !days.get(earlier)?.activity,
    )
  );
}

const openedWithinBaseline = (series: SpikeSeries, date: string): boolean =>
  daysBefore(addUtcDays(date, 1), SPIKE_BASELINE_DAYS).some((day) =>
    isNewMarket(series, day),
  );

export function spikesOn(series: SpikeSeries, date: string): DaySpike[] {
  const day = series.days.get(date);
  if (!day) return [];
  const reported = daysBefore(date, SPIKE_BASELINE_DAYS).filter((earlier) =>
    series.reported.has(earlier),
  );
  if (reported.length < SPIKE_MIN_BASELINE_DAYS) return [];
  if (isNewMarket(series, date)) {
    return [{ signal: 'newMarket', value: day.activity, usual: 0 }];
  }
  if (openedWithinBaseline(series, date)) return [];
  const baseline = reported.map((earlier) => series.days.get(earlier));
  const browsed = baseline.map((earlier) => earlier?.browse ?? 0);
  const installed = baseline.map((earlier) => earlier?.gets ?? 0);
  return [
    ...jumpOf('browse', day.browse ?? 0, SPIKE_MIN_BROWSE, browsed),
    ...jumpOf('install', day.gets, SPIKE_MIN_GETS, installed),
  ];
}

export function spikeRuns(
  series: SpikeSeries,
  from: string,
  through: string,
): FunnelSpike[] {
  const runs: FunnelSpike[] = [];
  const latest = new Map<FunnelSignal, FunnelSpike>();
  let date = addUtcDays(from, -SPIKE_BASELINE_DAYS);
  for (; date <= through; date = addUtcDays(date, 1)) {
    for (const { signal, value, usual } of spikesOn(series, date)) {
      const peak = { date, value };
      const run = latest.get(signal);
      if (run && date <= addUtcDays(run.to, SPIKE_QUIET_DAYS)) {
        run.to = date;
        if (value > run.peak.value) run.peak = peak;
        continue;
      }
      const started = { signal, from: date, to: date, peak, usual };
      latest.set(signal, started);
      runs.push(started);
    }
  }
  return runs.filter((run) => run.to >= from).reverse();
}

export function startingSpikes(
  scopes: readonly SpikeSeries[],
  date: string,
): ScopeSpike[] {
  const spikingOn = (day: string): ScopeSpike[] =>
    scopes.flatMap((scope) =>
      spikesOn(scope, day).map((spike) => ({
        ...spike,
        country: scope.country,
      })),
    );
  const spikes = spikingOn(date);
  if (spikes.length === 0) return [];
  const recent = new Set(
    daysBefore(date, SPIKE_QUIET_DAYS)
      .flatMap(spikingOn)
      .map(({ signal }) => signal),
  );
  return spikes.filter(
    ({ signal }) => signal === 'newMarket' || !recent.has(signal),
  );
}
