import { Prisma } from '@prisma/client';
import { QUERY_BOUNDS, ReviewSort } from '@asobeast/shared';
import {
  decodeCursorParts,
  encodeCursorParts,
  isRowId,
  readInstant,
} from '../common/page-cursor';

export interface ReviewCursor {
  score: number;
  reviewedAt: Date | null;
  id: string;
}

const STARS = QUERY_BOUNDS.reviewScore;

function readScore(value: string): number | null {
  const score = Number(value);
  const isStar =
    Number.isInteger(score) && score >= STARS.min && score <= STARS.max;
  return isStar && String(score) === value ? score : null;
}

export function encodeReviewCursor({
  score,
  reviewedAt,
  id,
}: ReviewCursor): string {
  return encodeCursorParts([
    String(score),
    reviewedAt?.toISOString() ?? '',
    id,
  ]);
}

export function decodeReviewCursor(value: string): ReviewCursor | null {
  const parts = decodeCursorParts(value);
  if (parts?.length !== 3) return null;
  const [stars, instant, id] = parts;
  const score = readScore(stars);
  const reviewedAt = instant === '' ? null : readInstant(instant);
  const unreadable = instant !== '' && reviewedAt === null;
  if (score === null || unreadable || !isRowId(id)) return null;
  return { score, reviewedAt, id };
}

function datedBehind({
  reviewedAt,
  id,
}: ReviewCursor): Prisma.ReviewWhereInput {
  if (reviewedAt === null) return { reviewedAt: null, id: { lt: id } };
  return {
    OR: [
      { reviewedAt: { lt: reviewedAt } },
      { reviewedAt, id: { lt: id } },
      { reviewedAt: null },
    ],
  };
}

export function reviewsAfter(
  sort: ReviewSort,
  cursor: ReviewCursor,
): Prisma.ReviewWhereInput {
  if (sort === 'newest') return datedBehind(cursor);
  return {
    OR: [
      { score: { gt: cursor.score } },
      { score: cursor.score, AND: [datedBehind(cursor)] },
    ],
  };
}
