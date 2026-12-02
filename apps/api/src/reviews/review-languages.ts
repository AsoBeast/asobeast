import { Store } from '@prisma/client';
import { googlePlayReviewLanguages } from '../store-providers/play-review-languages';

export function reviewLanguagesOf(store: Store, country: string): string[] {
  return store === Store.GOOGLE_PLAY ? googlePlayReviewLanguages(country) : [];
}

const syncedOrFirst = (
  wanted: readonly string[],
  synced: readonly string[],
): readonly string[] => (synced.length > 0 ? synced : wanted.slice(0, 1));

export function unsyncedReviewLanguages(
  wanted: readonly string[],
  synced: readonly string[],
): string[] {
  const known = syncedOrFirst(wanted, synced);
  return wanted.filter((language) => !known.includes(language));
}

export function knownReviewLanguages(
  wanted: readonly string[],
  synced: readonly string[],
): string[] {
  const known = syncedOrFirst(wanted, synced);
  return wanted.filter((language) => known.includes(language));
}

export const sameReviewLanguages = (
  wanted: readonly string[],
  synced: readonly string[],
): boolean =>
  wanted.length === synced.length &&
  wanted.every((language, index) => language === synced[index]);
