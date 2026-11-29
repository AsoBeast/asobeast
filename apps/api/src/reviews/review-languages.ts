import { Store } from '@prisma/client';
import { googlePlayReviewLanguages } from '../store-providers/play-review-languages';

export function reviewLanguagesOf(store: Store, country: string): string[] {
  return store === Store.GOOGLE_PLAY ? googlePlayReviewLanguages(country) : [];
}

export function unsyncedReviewLanguages(
  wanted: readonly string[],
  synced: readonly string[],
): string[] {
  const known = synced.length > 0 ? synced : wanted.slice(0, 1);
  return wanted.filter((language) => !known.includes(language));
}

export const sameReviewLanguages = (
  wanted: readonly string[],
  synced: readonly string[],
): boolean =>
  wanted.length === synced.length &&
  wanted.every((language, index) => language === synced[index]);
