import { ReviewResult } from '../store-providers/types';
import { TRANSLATION_CLEARED } from './review-translation';
import { StoredReview, storedReviewChanges } from './stored-review-changes';

const STORED: StoredReview = {
  score: 2,
  title: 'Crashes',
  text: 'Crashes on start',
  version: '2.0.0',
  reviewedAt: new Date('2026-09-01T08:00:00Z'),
  repliedAt: new Date('2026-09-02T08:00:00Z'),
  replyText: 'Fixed in 2.0.1',
};

const UNANSWERED: StoredReview = {
  ...STORED,
  repliedAt: null,
  replyText: null,
};

const fetched = (over: Partial<ReviewResult> = {}): ReviewResult => ({
  reviewId: 'r1',
  score: STORED.score,
  title: STORED.title ?? undefined,
  text: STORED.text,
  version: STORED.version ?? undefined,
  updatedAt: STORED.reviewedAt ?? undefined,
  repliedAt: STORED.repliedAt ?? undefined,
  replyText: STORED.replyText ?? undefined,
  ...over,
});

describe('storedReviewChanges', () => {
  it('changes nothing for a review the store answers unchanged or not at all', () => {
    expect(storedReviewChanges(STORED, fetched())).toEqual({});
    expect(storedReviewChanges(STORED, undefined)).toEqual({});
  });

  it('takes the edited score, text and date of a review the reviewer changed', () => {
    const edited = new Date('2026-09-05T08:00:00Z');

    expect(
      storedReviewChanges(
        STORED,
        fetched({
          score: 5,
          title: undefined,
          text: 'Works now, thanks',
          version: '2.0.1',
          updatedAt: edited,
        }),
      ),
    ).toEqual({
      score: 5,
      title: null,
      text: 'Works now, thanks',
      version: '2.0.1',
      reviewedAt: edited,
      ...TRANSLATION_CLEARED,
    });
  });

  it('clears the translation when an edit changes only the title', () => {
    const changes = storedReviewChanges(
      STORED,
      fetched({
        title: 'Fixed',
        updatedAt: new Date('2026-09-05T08:00:00Z'),
      }),
    );

    expect(changes).toMatchObject({ title: 'Fixed', ...TRANSLATION_CLEARED });
  });

  it('keeps the translation when only the score of an edited review changed', () => {
    const changes = storedReviewChanges(
      STORED,
      fetched({ score: 4, updatedAt: new Date('2026-09-05T08:00:00Z') }),
    );

    expect(changes).toMatchObject({ score: 4 });
    expect(changes).not.toHaveProperty('translatedText');
  });

  it('keeps the stored version when the edited review names none', () => {
    const changes = storedReviewChanges(
      STORED,
      fetched({
        version: undefined,
        updatedAt: new Date('2026-09-05T08:00:00Z'),
      }),
    );

    expect(changes.version).toBe('2.0.0');
  });

  it('ignores an older or undated store answer', () => {
    expect(
      storedReviewChanges(
        STORED,
        fetched({ text: 'Old', updatedAt: new Date('2026-08-01T00:00:00Z') }),
      ),
    ).toEqual({});
    expect(
      storedReviewChanges(
        { ...STORED, reviewedAt: null },
        fetched({ text: 'Undated' }),
      ),
    ).toEqual({});
  });

  it('records a reply the developer posted or edited later', () => {
    const later = new Date('2026-09-06T08:00:00Z');

    expect(
      storedReviewChanges(
        STORED,
        fetched({ repliedAt: later, replyText: 'Fixed in 2.0.2' }),
      ),
    ).toEqual({ repliedAt: later, replyText: 'Fixed in 2.0.2' });
    expect(storedReviewChanges(UNANSWERED, fetched())).toEqual({
      repliedAt: STORED.repliedAt,
      replyText: STORED.replyText,
      firstRepliedAt: STORED.repliedAt,
      scoreAtReply: 2,
    });
  });

  it('takes the edited score when the reply came after the edit', () => {
    const repliedAt = new Date('2026-09-06T08:00:00Z');

    expect(
      storedReviewChanges(
        UNANSWERED,
        fetched({
          score: 4,
          updatedAt: new Date('2026-09-05T08:00:00Z'),
          repliedAt,
        }),
      ),
    ).toMatchObject({ score: 4, scoreAtReply: 4, firstRepliedAt: repliedAt });
  });

  it('keeps the stored score when the edit came after the reply', () => {
    expect(
      storedReviewChanges(
        UNANSWERED,
        fetched({ score: 5, updatedAt: new Date('2026-09-05T08:00:00Z') }),
      ),
    ).toMatchObject({
      score: 5,
      scoreAtReply: 2,
      firstRepliedAt: STORED.repliedAt,
    });
  });

  it('leaves the facts unknown for a reply older than the stored review', () => {
    const repliedAt = new Date('2026-08-30T08:00:00Z');

    expect(storedReviewChanges(UNANSWERED, fetched({ repliedAt }))).toEqual({
      repliedAt,
      replyText: STORED.replyText,
    });
  });

  it('ignores the score of a store answer it does not take', () => {
    const changes = storedReviewChanges(
      UNANSWERED,
      fetched({ score: 1, updatedAt: new Date('2026-08-01T08:00:00Z') }),
    );

    expect(changes).toMatchObject({
      scoreAtReply: 2,
      firstRepliedAt: STORED.repliedAt,
    });
    expect(changes).not.toHaveProperty('score');
  });

  it('leaves the facts of an undated review unknown', () => {
    expect(
      storedReviewChanges(
        { ...UNANSWERED, reviewedAt: null },
        fetched({ score: 5 }),
      ),
    ).toEqual({ repliedAt: STORED.repliedAt, replyText: STORED.replyText });
  });

  it('leaves the facts of a review answered before they were kept unknown', () => {
    const repliedAt = new Date('2026-09-06T08:00:00Z');

    expect(storedReviewChanges(STORED, fetched({ repliedAt }))).toEqual({
      repliedAt,
    });
  });
});
