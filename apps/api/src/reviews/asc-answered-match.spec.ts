import type { AscCustomerReview } from '../store-connect/asc-reviews-api';
import {
  matchAnsweredReviews,
  type MatchableReview,
} from './asc-answered-match';

const stored = (
  id: string,
  overrides: Partial<MatchableReview> = {},
): MatchableReview => ({
  id,
  storeReviewId: null,
  userName: 'sleepless',
  score: 1,
  title: 'Crashes on launch',
  text: 'Every time I open it the app closes.',
  reviewedAt: new Date('2026-09-05T15:12:00.000Z'),
  ...overrides,
});

const answered = (
  id: string,
  overrides: Partial<AscCustomerReview> = {},
): AscCustomerReview => ({
  id,
  rating: 1,
  title: 'Crashes on launch',
  body: 'Every time I open it the app closes.',
  reviewerNickname: 'sleepless',
  createdDate: '2026-09-05T08:12:00-07:00',
  territory: 'USA',
  ...overrides,
});

const matchedIds = (
  reviews: MatchableReview[],
  list: AscCustomerReview[],
): Record<string, string> =>
  Object.fromEntries(
    [...matchAnsweredReviews(reviews, list)].map(([id, { id: storeId }]) => [
      id,
      storeId,
    ]),
  );

describe('matchAnsweredReviews', () => {
  it('matches by the kept id even when the customer changed the words since', () => {
    const changed = answered('asc-1', {
      rating: 5,
      title: 'Works again',
      body: 'Thank you.',
    });

    expect(
      matchAnsweredReviews(
        [stored('r1', { storeReviewId: 'asc-1' })],
        [changed],
      ),
    ).toEqual(new Map([['r1', changed]]));
  });

  it('matches rating, title, text and author for a review without an id', () => {
    expect(
      matchedIds(
        [stored('r1'), stored('r2', { userName: 'other', score: 4 })],
        [
          answered('asc-0', { rating: 2 }),
          answered('asc-2', { reviewerNickname: 'other', rating: 4 }),
          answered('asc-1', {
            title: ' Crashes on launch ',
            reviewerNickname: 'sleepless ',
          }),
        ],
      ),
    ).toEqual({ r1: 'asc-1', r2: 'asc-2' });
  });

  it('leaves a review alone when one of two equal fits is listed twice', () => {
    expect(
      matchedIds(
        [stored('r1')],
        [answered('asc-1'), answered('asc-1'), answered('asc-2')],
      ),
    ).toEqual({});
  });

  it('leaves a review alone when two answered reviews fit it equally well', () => {
    expect(
      matchedIds([stored('r1')], [answered('asc-1'), answered('asc-2')]),
    ).toEqual({});
  });

  it('takes a review the list holds twice as one', () => {
    expect(
      matchedIds([stored('r1')], [answered('asc-1'), answered('asc-1')]),
    ).toEqual({ r1: 'asc-1' });
  });

  it('leaves two stored reviews alone when both fit the same answered review', () => {
    expect(
      matchedIds([stored('r1'), stored('r2')], [answered('asc-1')]),
    ).toEqual({});
  });

  it('never gives a review an id that another one holds', () => {
    expect(
      matchedIds(
        [stored('r1'), stored('r2', { storeReviewId: 'asc-1' })],
        [answered('asc-1')],
      ),
    ).toEqual({ r2: 'asc-1' });
  });

  it('does not match the same words by another author', () => {
    expect(
      matchedIds(
        [stored('r1')],
        [
          answered('asc-1', { reviewerNickname: 'someone' }),
          answered('asc-2', { reviewerNickname: null }),
        ],
      ),
    ).toEqual({});
  });

  it.each([null, '  '])(
    'does not match a review without an author by its words: %j',
    (userName) => {
      expect(
        matchedIds(
          [stored('r1', { userName })],
          [answered('asc-1', { reviewerNickname: userName })],
        ),
      ).toEqual({});
    },
  );

  it('does not match by words a review whose kept id left the list', () => {
    expect(
      matchedIds(
        [stored('r1', { storeReviewId: 'asc-gone' })],
        [answered('asc-1')],
      ),
    ).toEqual({});
  });

  it('matches 2,000 answered against 5,000 stored reviews within a second', () => {
    const reviews = Array.from({ length: 5_000 }, (_, index) =>
      stored(`r${index}`, { userName: `author ${index}` }),
    );
    const list = Array.from({ length: 2_000 }, (_, index) =>
      answered(`asc-${index}`, { reviewerNickname: `author ${index}` }),
    );
    const startedAt = performance.now();

    const matches = matchAnsweredReviews(reviews, list);

    expect(performance.now() - startedAt).toBeLessThan(1_000);
    expect(matches.size).toBe(2_000);
    expect(matches.get('r1999')?.id).toBe('asc-1999');
  });
});
