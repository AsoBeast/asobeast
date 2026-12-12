import {
  type FallenMarketRating,
  type ReleaseDay,
  utcDayOf,
} from '@asobeast/shared';
import {
  type MeasuredDrop,
  rated,
  type RatedSnapshot,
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

export const FALLEN_MARKET_EDGE_DAYS = 2;
const EDGE_MS = FALLEN_MARKET_EDGE_DAYS * 86_400_000;
export const FALLEN_MARKETS_LIMIT = 5;

export interface MarketWindow {
  since: Date;
  now: Date;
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
  const versioned = oldestFirst(captures).filter((row) => row.version !== null);
  const byVersion = new Map<string, VersionCapture[]>();
  for (const row of versioned) {
    const version = row.version ?? '';
    byVersion.set(version, [...(byVersion.get(version) ?? []), row]);
  }
  return [...byVersion]
    .map(([version, rows]) => releaseOf(version, rows, versioned[0]))
    .filter(
      (release): release is Release =>
        release !== null && release.releasedAt >= since,
    )
    .sort((a, b) => b.releasedAt.getTime() - a.releasedAt.getTime());
}

export const releaseDayOf = (release: Release): ReleaseDay => ({
  version: release.version,
  releasedOn: utcDayOf(release.releasedAt),
});

export function attributedRelease(
  releases: readonly Release[],
  visibleBefore: (releasedAt: Date) => boolean,
): Release | null {
  return releases.find((release) => !visibleBefore(release.releasedAt)) ?? null;
}

function fellBefore(
  history: readonly RatedSnapshot[],
  from: number,
  referenceAt: Date,
): (releasedAt: Date) => boolean {
  const readings = oldestFirst(history.filter(rated)).filter(
    (snapshot) => snapshot.capturedAt > referenceAt,
  );
  return (releasedAt) => {
    const lastBefore = readings
      .filter((snapshot) => snapshot.capturedAt < releasedAt)
      .at(-1);
    return (
      lastBefore !== undefined && wholeTenths(from, lastBefore.ratingAvg) >= 1
    );
  };
}

export function dropRelease(
  history: readonly (RatedSnapshot & VersionCapture)[],
  { drop, reference }: MeasuredDrop,
): Release | null {
  if (drop.version === null) return null;
  const since = new Date(`${drop.fromDate}T00:00:00.000Z`);
  const releases = releasesSince(history, since).filter(
    (release) => release.version !== reference.version,
  );
  return attributedRelease(
    releases,
    fellBefore(history, drop.from, reference.capturedAt),
  );
}

function fallenMarket(
  country: string,
  captures: readonly MarketCapture[],
  { since, now }: MarketWindow,
): FallenMarketRating | null {
  const readings = oldestFirst(captures.filter(rated)).filter(
    (row) => row.capturedAt >= since && row.capturedAt <= now,
  );
  const reference = readings[0];
  const latest = readings.at(-1);
  if (!reference || !latest || latest === reference) return null;
  if (reference.capturedAt.getTime() > since.getTime() + EDGE_MS) return null;
  if (latest.capturedAt.getTime() < now.getTime() - EDGE_MS) return null;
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
  window: MarketWindow,
): FallenMarketRating[] {
  const byCountry = new Map<string, MarketCapture[]>();
  for (const row of captures) {
    byCountry.set(row.country, [...(byCountry.get(row.country) ?? []), row]);
  }
  return [...byCountry]
    .map(([country, rows]) => fallenMarket(country, rows, window))
    .filter((market): market is FallenMarketRating => market !== null)
    .sort(
      (a, b) =>
        b.from - b.to - (a.from - a.to) || a.country.localeCompare(b.country),
    )
    .slice(0, FALLEN_MARKETS_LIMIT);
}
