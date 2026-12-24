import type { CheckedKeyword, CheckedMarket, PlayApp } from './estimates-check';

export const sum = (values: Iterable<number>): number =>
  [...values].reduce((total, value) => total + value, 0);

function joinedMarket(copies: readonly CheckedMarket[]): CheckedMarket {
  const positions = new Map<string, number | null>();
  for (const [day, position] of copies.flatMap((copy) => [...copy.positions])) {
    const kept = positions.get(day) ?? null;
    positions.set(
      day,
      kept === null || position === null
        ? (kept ?? position)
        : Math.min(kept, position),
    );
  }
  const classes = copies.map(({ keywordClass }) => keywordClass);
  const volumes = copies.map(({ volume }) => volume);
  return {
    country: copies[0].country,
    volume: volumes.find((volume) => volume !== null) ?? null,
    keywordClass: classes.every((kind) => kind === 'generic')
      ? 'generic'
      : classes.find((kind) => kind !== 'generic'),
    positions,
  };
}

export function mergedKeywords(
  copies: ReadonlyArray<{ keywords: readonly CheckedKeyword[] }>,
): CheckedKeyword[] {
  const terms = new Map<string, Map<string, CheckedMarket[]>>();
  for (const { term, markets } of copies.flatMap(({ keywords }) => keywords)) {
    const byCountry = terms.get(term) ?? new Map<string, CheckedMarket[]>();
    for (const market of markets) {
      byCountry.set(market.country, [
        ...(byCountry.get(market.country) ?? []),
        market,
      ]);
    }
    terms.set(term, byCountry);
  }
  return [...terms].map(([term, byCountry]) => ({
    term,
    markets: [...byCountry.values()].map(joinedMarket),
  }));
}

export function copiesByStoreApp<Reading extends { storeAppId: string }>(
  readings: readonly Reading[],
): Reading[][] {
  const byApp = new Map<string, Reading[]>();
  for (const reading of readings) {
    byApp.set(reading.storeAppId, [
      ...(byApp.get(reading.storeAppId) ?? []),
      reading,
    ]);
  }
  return [...byApp.values()];
}

export function fullest<Copy>(
  copies: readonly Copy[],
  ...measures: Array<(copy: Copy) => number>
): Copy {
  const holdsMore = (copy: Copy, best: Copy): boolean => {
    const gap = measures
      .map((measure) => measure(copy) - measure(best))
      .find((difference) => difference !== 0);
    return gap !== undefined && gap > 0;
  };
  return copies.reduce((best, copy) => (holdsMore(copy, best) ? copy : best));
}

function fullestTerms(copies: readonly PlayApp[]): PlayApp['terms'] {
  const months = new Set(copies.flatMap(({ terms }) => [...terms.keys()]));
  return new Map(
    [...months].map((month) => [
      month,
      fullest(
        copies.flatMap(({ terms }) => terms.get(month) ?? []),
        (named) => named.size,
        (named) => sum(named.values()),
      ),
    ]),
  );
}

export function onePlayApp(copies: readonly PlayApp[]): PlayApp {
  return {
    storeAppId: copies[0].storeAppId,
    installs: fullest(copies, ({ installs }) => sum(installs.values()))
      .installs,
    terms: fullestTerms(copies),
    keywords: mergedKeywords(copies),
  };
}
