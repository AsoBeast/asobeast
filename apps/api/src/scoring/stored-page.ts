import { SerpApp } from './formulas';

export interface StoredPage {
  resultCount: number;
  top10: SerpApp[];
  competitors: SerpApp[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const textOf = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined;

const numberOf = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const storedApp = (value: unknown): SerpApp => {
  const item = isRecord(value) ? value : {};
  return {
    storeAppId: textOf(item.storeAppId),
    title: textOf(item.title) ?? '',
    developer: textOf(item.developer),
    ratingCount: numberOf(item.ratingCount),
    daysSinceRelease: numberOf(item.daysSinceRelease),
  };
};

const storedApps = (value: unknown): SerpApp[] =>
  Array.isArray(value) ? value.map(storedApp) : [];

export function readStoredPage(stats: unknown): StoredPage | null {
  if (!isRecord(stats) || !Array.isArray(stats.top10)) {
    return null;
  }
  const top10 = storedApps(stats.top10);
  return {
    resultCount: numberOf(stats.resultCount) ?? top10.length,
    top10,
    competitors: storedApps(stats.competitors),
  };
}
