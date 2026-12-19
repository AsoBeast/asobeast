import { REPLY_TIME_MIN_REPLIES } from '@asobeast/shared';
import { type ReplyStatsRow, toReplyStats } from './review-reply-stats';

const total = (row: Partial<ReplyStatsRow> = {}): ReplyStatsRow => ({
  score: null,
  reviews: 30,
  replied: 24,
  timed: 10,
  medianSeconds: 3600,
  ...row,
});

const stars = (
  score: number,
  reviews: number,
  replied: number,
): ReplyStatsRow => ({
  score,
  reviews,
  replied,
  timed: replied,
  medianSeconds: 60,
});

describe('toReplyStats', () => {
  it('lists all five stars, five first, with zeros for the missing ones', () => {
    const { byScore } = toReplyStats([
      stars(1, 5, 4),
      stars(4, 2, 1),
      total({ reviews: 7, replied: 5 }),
    ]);

    expect(byScore).toEqual([
      { score: 5, reviews: 0, replied: 0 },
      { score: 4, reviews: 2, replied: 1 },
      { score: 3, reviews: 0, replied: 0 },
      { score: 2, reviews: 0, replied: 0 },
      { score: 1, reviews: 5, replied: 4 },
    ]);
  });

  it('reads the totals from the row without a star', () => {
    expect(toReplyStats([stars(1, 5, 4), total()])).toMatchObject({
      reviews: 30,
      replied: 24,
      timedReplies: 10,
      medianReplySeconds: 3600,
    });
  });

  it('answers no time under the minimum and says how many there are', () => {
    const timed = REPLY_TIME_MIN_REPLIES - 1;

    expect(toReplyStats([total({ timed, medianSeconds: 60 })])).toMatchObject({
      timedReplies: 4,
      medianReplySeconds: null,
    });
  });

  it('answers the time from the minimum on', () => {
    const timed = REPLY_TIME_MIN_REPLIES;

    expect(toReplyStats([total({ timed, medianSeconds: 60 })])).toMatchObject({
      timedReplies: 5,
      medianReplySeconds: 60,
    });
  });

  it('keeps a time of zero seconds', () => {
    expect(toReplyStats([total({ medianSeconds: 0 })]).medianReplySeconds).toBe(
      0,
    );
  });

  it('rounds to whole seconds', () => {
    expect(
      toReplyStats([total({ medianSeconds: 90.5 })]).medianReplySeconds,
    ).toBe(91);
  });

  it('answers zeros for no rows', () => {
    expect(toReplyStats([])).toEqual({
      reviews: 0,
      replied: 0,
      byScore: [5, 4, 3, 2, 1].map((score) => ({
        score,
        reviews: 0,
        replied: 0,
      })),
      timedReplies: 0,
      medianReplySeconds: null,
    });
  });
});
