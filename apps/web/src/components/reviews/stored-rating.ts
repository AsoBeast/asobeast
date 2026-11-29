import type { AppDetail, Store } from "@asobeast/shared";

export type StoredRating = { store: Store; average: number; count: number };

export function storedRating(app: AppDetail | undefined): StoredRating | null {
  const snapshot = app?.latestSnapshot;
  if (!app || app.isCompetitor || !snapshot) return null;
  const { ratingAvg, ratingCount } = snapshot;
  if (ratingCount === null) return null;
  const average = ratingAvg ?? (ratingCount === 0 ? 0 : null);
  if (average === null) return null;
  return { store: app.store, average, count: ratingCount };
}
