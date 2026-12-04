import { type FallenMarketRating, utcDayOf } from '@asobeast/shared';
import {
  rated,
  type RatedSnapshot,
  type RatingDrop,
  type RatingReading,
  wholeTenths,
} from './rating-drop';

export interface VersionCapture {
  capturedAt: Date;
  version: string | null;
  storeUpdatedAt: Date | null;
}

export interface Release {
  version: string;
  releasedAt: Date;
}

export interface MarketCapture extends RatingReading {
  country: string;
  capturedAt: Date;
}

const oldestFirst = <T extends { capturedAt: Date }>(rows: readonly T[]): T[] =>
  [...rows].sort((a, b) => a.capturedAt.getTime() - b.capturedAt.getTime());

function releaseOf(
  version: string,
  captures: readonly VersionCapture[],
  firstOfAll: VersionCapture,
): Release | null {
  const first = captures[0];
  const reported = captures.find((row) => row.storeUpdatedAt !== null);
  if (reported?.storeUpdatedAt) {
    return { version, releasedAt: reported.storeUpdatedAt };
  }
  return first === firstOfAll
    ? null
    : { version, releasedAt: first.capturedAt };
}

export function releasesSince(
  captures: readonly VersionCapture[],
  since: Date,
): Release[] {
  const ordered = oldestFirst(captures);
  const byVersion = new Map<string, VersionCapture[]>();
  for (const row of ordered) {
    if (row.version === null) continue;
    byVersion.set(row.version, [...(byVersion.get(row.version) ?? []), row]);
  }
  return [...byVersion]
    .map(([version, rows]) => releaseOf(version, rows, ordered[0]))
    .filter(
      (release): release is Release =>
        release !== null && release.releasedAt >= since,
    )
    .sort((a, b) => b.releasedAt.getTime() - a.releasedAt.getTime());
}

export function attributedRelease(
  releases: readonly Release[],
  visibleBefore: (releasedAt: Date) => boolean,
): Release | null {
  return releases.find((release) => !visibleBefore(release.releasedAt)) ?? null;
}

export function releasedOnBeforeDrop(
  history: readonly (RatedSnapshot & VersionCapture)[],
  drop: RatingDrop,
): string | null {
  if (drop.version === null) return null;
  const release = releasesSince(history, new Date(0)).find(
    (candidate) => candidate.version === drop.version,
  );
  if (!release) return null;
  const visibleBefore = history.some(
    (snapshot) =>
      utcDayOf(snapshot.capturedAt) > drop.fromDate &&
      snapshot.capturedAt < release.releasedAt &&
      rated(snapshot) &&
      wholeTenths(drop.from, snapshot.ratingAvg) >= 1,
  );
  return visibleBefore ? null : utcDayOf(release.releasedAt);
}

function fallenMarket(
  country: string,
  captures: readonly MarketCapture[],
  since: Date,
): FallenMarketRating | null {
  const readings = oldestFirst(captures.filter(rated)).filter(
    (row) => row.capturedAt >= since,
  );
  const reference = readings[0];
  const latest = readings.at(-1);
  if (!reference || !latest || latest === reference) return null;
  if (wholeTenths(reference.ratingAvg, latest.ratingAvg) < 1) return null;
  return {
    country,
    from: reference.ratingAvg,
    to: latest.ratingAvg,
    ratingCount: latest.ratingCount,
  };
}

export function fallenMarkets(
  captures: readonly MarketCapture[],
  since: Date,
): FallenMarketRating[] {
  const byCountry = new Map<string, MarketCapture[]>();
  for (const row of captures) {
    byCountry.set(row.country, [...(byCountry.get(row.country) ?? []), row]);
  }
  return [...byCountry]
    .map(([country, rows]) => fallenMarket(country, rows, since))
    .filter((market): market is FallenMarketRating => market !== null)
    .sort(
      (a, b) =>
        b.from - b.to - (a.from - a.to) || a.country.localeCompare(b.country),
    );
}
