import type { ReviewResult } from '../store-providers/types';
import { newReviewRow } from './new-review-row';

const CHECKED_AT = new Date('2026-09-08T03:00:00Z');
const REVIEWED_AT = new Date('2026-09-01T08:00:00Z');
const REPLIED_AT = new Date('2026-09-02T08:00:00Z');

const review = (over: Partial<ReviewResult> = {}): ReviewResult => ({
  reviewId: 'g1',
  score: 2,
  text: 'Crashes on start',
  updatedAt: REVIEWED_AT,
  ...over,
});

describe('newReviewRow', () => {
  it('keeps the date a review had when it was first stored', () => {
    expect(newReviewRow('app-1', review(), CHECKED_AT).firstReviewedAt).toBe(
      REVIEWED_AT,
    );
    expect(
      newReviewRow('app-1', review({ updatedAt: undefined }), null)
        .firstReviewedAt,
    ).toBeNull();
  });

  it('knows the score of a reply that came after the review', () => {
    expect(
      newReviewRow('app-1', review({ repliedAt: REPLIED_AT }), CHECKED_AT),
    ).toMatchObject({ firstRepliedAt: REPLIED_AT, scoreAtReply: 2 });
  });

  it('does not guess for a reply older than the review', () => {
    const older = new Date('2026-08-30T08:00:00Z');

    const row = newReviewRow('app-1', review({ repliedAt: older }), CHECKED_AT);

    expect(row.repliedAt).toBe(older);
    expect(row).not.toHaveProperty('firstRepliedAt');
    expect(row).not.toHaveProperty('scoreAtReply');
  });

  it('keeps no reply facts where the store answers none', () => {
    const row = newReviewRow('app-1', review({ repliedAt: REPLIED_AT }), null);

    expect(row.repliedAt).toBeNull();
    expect(row).not.toHaveProperty('firstRepliedAt');
    expect(row).not.toHaveProperty('scoreAtReply');
  });
});
