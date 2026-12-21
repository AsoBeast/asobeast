import type { AscCustomerReview } from '../store-connect/asc-reviews-api';
import {
  matchCustomerReview,
  type StoredReview,
  trimmed,
} from './asc-review-match';

export interface MatchableReview extends StoredReview {
  id: string;
  storeReviewId: string | null;
}

const identityOf = (
  author: string | null,
  rating: number,
  title: string | null,
  text: string,
): string =>
  JSON.stringify([trimmed(author), rating, trimmed(title), trimmed(text)]);

function groupedByIdentity<T extends AscCustomerReview>(
  answered: readonly T[],
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const review of answered) {
    const { reviewerNickname, rating, title, body } = review;
    const identity = identityOf(reviewerNickname, rating, title, body);
    const group = groups.get(identity);
    if (group) group.push(review);
    else groups.set(identity, [review]);
  }
  return groups;
}

function matchedByWords<T extends AscCustomerReview>(
  stored: readonly MatchableReview[],
  free: readonly T[],
): Map<string, T> {
  const groups = groupedByIdentity(free);
  const claims = new Map<string, { answered: T; reviewIds: string[] }>();
  for (const review of stored) {
    if (trimmed(review.userName) === null) continue;
    const { userName, score, title, text } = review;
    const group = groups.get(identityOf(userName, score, title, text)) ?? [];
    const match = matchCustomerReview(review, group);
    if (!match) continue;
    const claim = claims.get(match.id);
    if (claim) claim.reviewIds.push(review.id);
    else claims.set(match.id, { answered: match, reviewIds: [review.id] });
  }
  return new Map(
    [...claims.values()].flatMap(({ answered, reviewIds }) =>
      reviewIds.length === 1 ? [[reviewIds[0], answered] as const] : [],
    ),
  );
}

export function matchAnsweredReviews<T extends AscCustomerReview>(
  stored: readonly MatchableReview[],
  answered: readonly T[],
): Map<string, T> {
  const byStoreId = new Map(answered.map((review) => [review.id, review]));
  const matches = new Map<string, T>();
  const heldIds = new Set<string>();
  for (const { id, storeReviewId } of stored) {
    if (storeReviewId === null) continue;
    heldIds.add(storeReviewId);
    const kept = byStoreId.get(storeReviewId);
    if (kept) matches.set(id, kept);
  }
  const byWords = matchedByWords(
    stored.filter(({ storeReviewId }) => storeReviewId === null),
    [...byStoreId.values()].filter(({ id }) => !heldIds.has(id)),
  );
  return new Map([...matches, ...byWords]);
}
