import { firstReplyFacts } from './review-reply-facts';

const REPLIED = new Date('2026-09-05T08:00:00Z');

const version = (score: number, reviewedAt: string | null) => ({
  score,
  reviewedAt: reviewedAt === null ? null : new Date(reviewedAt),
});

describe('firstReplyFacts', () => {
  it('answers nothing without a reply', () => {
    const versions = [version(2, '2026-09-01T08:00:00Z')];

    expect(firstReplyFacts(null, versions)).toBeUndefined();
    expect(firstReplyFacts(undefined, versions)).toBeUndefined();
  });

  it('takes the score of the newest version not later than the reply', () => {
    const original = version(2, '2026-09-01T08:00:00Z');

    expect(
      firstReplyFacts(REPLIED, [version(5, '2026-09-07T08:00:00Z'), original]),
    ).toEqual({ firstRepliedAt: REPLIED, scoreAtReply: 2 });
    expect(
      firstReplyFacts(REPLIED, [version(4, '2026-09-04T08:00:00Z'), original]),
    ).toEqual({ firstRepliedAt: REPLIED, scoreAtReply: 4 });
  });

  it('counts a reply of the same second as given to that version', () => {
    expect(
      firstReplyFacts(REPLIED, [version(3, '2026-09-05T08:00:00Z')]),
    ).toEqual({ firstRepliedAt: REPLIED, scoreAtReply: 3 });
  });

  it('answers nothing for a reply older than every version, or for undated versions', () => {
    expect(
      firstReplyFacts(REPLIED, [
        version(5, '2026-09-07T08:00:00Z'),
        version(4, '2026-09-06T08:00:00Z'),
      ]),
    ).toBeUndefined();
    expect(firstReplyFacts(REPLIED, [version(2, null)])).toBeUndefined();
    expect(firstReplyFacts(REPLIED, [])).toBeUndefined();
  });
});
