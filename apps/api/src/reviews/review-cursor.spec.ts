import type { Prisma } from '@prisma/client';
import { REVIEW_SORTS, type ReviewSort } from '@asobeast/shared';
import {
  decodeReviewCursor,
  encodeReviewCursor,
  ReviewCursor,
  reviewsAfter,
} from './review-cursor';

const AT = new Date('2026-09-01T08:00:00Z');

const textCursor = (text: string) => Buffer.from(text).toString('base64url');

describe('encodeReviewCursor and decodeReviewCursor', () => {
  it.each<[string, ReviewCursor]>([
    ['a dated', { score: 2, reviewedAt: AT, id: 'r5' }],
    ['an undated', { score: 5, reviewedAt: null, id: 'cm_r-6' }],
  ])('reads back what it wrote for %s row', (_, row) => {
    expect(decodeReviewCursor(encodeReviewCursor(row))).toEqual(row);
  });

  it.each([
    ['an empty value', ''],
    ['a value over the length limit', 'a'.repeat(201)],
    ['an empty id', textCursor('5||')],
    ['a score below one', textCursor('0||abc')],
    ['a score above five', textCursor('6||abc')],
    ['a fractional score', textCursor('2.5||abc')],
    ['an empty score', textCursor('||abc')],
    ['an impossible day', textCursor('1|2026-13-40T00:00:00.000Z|abc')],
    ['a day without a time', textCursor('1|2026-09-01|abc')],
    [
      'a year before the first',
      textCursor('1|-000001-01-01T00:00:00.000Z|abc'),
    ],
    ['the year zero', textCursor('1|0000-01-01T00:00:00.000Z|abc')],
    ['a year past 9999', textCursor('1|+010000-01-01T00:00:00.000Z|abc')],
    ['an id with a space', textCursor('1||a b')],
    ['two parts', textCursor('1|abc')],
    ['four parts', textCursor('1||abc|d')],
  ])('refuses %s', (_, value) => {
    expect(decodeReviewCursor(value)).toBeNull();
  });
});

describe('reviewsAfter', () => {
  it('continues the newest reviews after a dated one', () => {
    expect(
      reviewsAfter('newest', { score: 2, reviewedAt: AT, id: 'r5' }),
    ).toEqual({
      OR: [
        { reviewedAt: { lt: AT } },
        { reviewedAt: AT, id: { lt: 'r5' } },
        { reviewedAt: null },
      ],
    });
  });

  it('continues the newest reviews after an undated one', () => {
    expect(
      reviewsAfter('newest', { score: 2, reviewedAt: null, id: 'r5' }),
    ).toEqual({ reviewedAt: null, id: { lt: 'r5' } });
  });

  it('continues the lowest reviews after a dated one', () => {
    expect(
      reviewsAfter('lowest', { score: 2, reviewedAt: AT, id: 'r5' }),
    ).toEqual({
      OR: [
        { score: { gt: 2 } },
        {
          score: 2,
          AND: [
            {
              OR: [
                { reviewedAt: { lt: AT } },
                { reviewedAt: AT, id: { lt: 'r5' } },
                { reviewedAt: null },
              ],
            },
          ],
        },
      ],
    });
  });

  it('continues the lowest reviews after an undated one', () => {
    expect(
      reviewsAfter('lowest', { score: 2, reviewedAt: null, id: 'r5' }),
    ).toEqual({
      OR: [
        { score: { gt: 2 } },
        { score: 2, AND: [{ reviewedAt: null, id: { lt: 'r5' } }] },
      ],
    });
  });

  describe('over a mixed list', () => {
    const day = (value: string) => new Date(`${value}T08:00:00Z`);
    const row = (
      id: string,
      score: number,
      reviewedAt: Date | null,
    ): ReviewCursor => ({ id, score, reviewedAt });

    const ROWS: ReviewCursor[] = [
      row('r0', 1, day('2026-09-03')),
      row('r1', 1, day('2026-09-01')),
      row('r2', 1, day('2026-09-01')),
      row('r3', 1, null),
      row('r4', 1, null),
      row('r5', 4, day('2026-09-04')),
      row('r6', 4, day('2026-09-02')),
      row('r7', 4, day('2026-09-01')),
      row('r8', 4, day('2026-08-01')),
      row('r9', 4, null),
    ];

    const behind = (
      sort: ReviewSort,
      left: ReviewCursor,
      right: ReviewCursor,
    ) =>
      (sort === 'lowest' ? left.score - right.score : 0) ||
      (right.reviewedAt?.getTime() ?? -Infinity) -
        (left.reviewedAt?.getTime() ?? -Infinity) ||
      (left.id < right.id ? 1 : -1);

    const compares = (
      value: number | string | Date | null,
      condition: unknown,
    ): boolean => {
      if (condition === null || typeof condition !== 'object') {
        return value === condition;
      }
      if (condition instanceof Date) {
        return value instanceof Date && value.getTime() === condition.getTime();
      }
      if (value === null) return false;
      return Object.entries(condition).every(([operator, bound]) =>
        operator === 'lt' ? value < bound : value > bound,
      );
    };

    const matches = (
      candidate: ReviewCursor,
      where: Prisma.ReviewWhereInput,
    ): boolean =>
      Object.entries(where).every(([key, condition]) => {
        if (key === 'OR') {
          return (condition as Prisma.ReviewWhereInput[]).some((branch) =>
            matches(candidate, branch),
          );
        }
        if (key === 'AND') {
          return (condition as Prisma.ReviewWhereInput[]).every((branch) =>
            matches(candidate, branch),
          );
        }
        return compares(candidate[key as keyof ReviewCursor], condition);
      });

    it.each(REVIEW_SORTS)('walks it one row at a time by %s', (sort) => {
      const ordered = [...ROWS].sort((left, right) =>
        behind(sort, left, right),
      );

      ordered.forEach((cursor, index) => {
        const where = reviewsAfter(sort, cursor);
        expect(
          ordered
            .filter((candidate) => matches(candidate, where))
            .map(({ id }) => id),
        ).toEqual(ordered.slice(index + 1).map(({ id }) => id));
      });
    });
  });
});
