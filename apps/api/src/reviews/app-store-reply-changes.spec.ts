import type { AscPublishedReply } from '../store-connect/asc-reviews-api';
import {
  type AnsweredRow,
  appStoreReplyChanges,
  CLOCK_SLACK_MS,
} from './app-store-reply-changes';
import { REPLY_UNPOSTED } from './reply-resets';

const REVIEWED = new Date('2026-09-05T15:12:00.000Z');
const REPLIED = new Date('2026-09-06T09:00:00.000Z');
const TEXT = 'Fixed in 3.5, please update.';

const row = (overrides: Partial<AnsweredRow> = {}): AnsweredRow => ({
  score: 1,
  reviewedAt: REVIEWED,
  repliedAt: null,
  replyText: null,
  withdrawnResponseId: null,
  reply: null,
  ...overrides,
});

const posted = (
  overrides: Partial<NonNullable<AnsweredRow['reply']>> = {},
): AnsweredRow =>
  row({
    repliedAt: REPLIED,
    replyText: TEXT,
    reply: {
      postedAt: REPLIED,
      postedText: TEXT,
      postState: 'pending',
      storeResponseId: 'resp-1',
      ...overrides,
    },
  });

const served = (
  overrides: Partial<AscPublishedReply> = {},
): AscPublishedReply => ({
  responseId: 'resp-1',
  text: TEXT,
  repliedAt: REPLIED,
  state: 'PUBLISHED',
  ...overrides,
});

const afterPost = (ms: number): Date => new Date(REPLIED.getTime() + ms);

describe('appStoreReplyChanges', () => {
  it('skips a withdrawn reply whose row was discarded and stores a new one', () => {
    const withdrawn = row({ withdrawnResponseId: 'resp-1' });

    expect(appStoreReplyChanges(withdrawn, served(), 1)).toEqual({});
    expect(
      appStoreReplyChanges(withdrawn, served({ responseId: 'resp-2' }), 1),
    ).toHaveProperty('review.replyText');
  });

  describe('for a reply that was not posted from here', () => {
    it('stores the text, the date and the first reply facts of a new reply', () => {
      expect(appStoreReplyChanges(row(), served(), 1)).toEqual({
        review: {
          repliedAt: REPLIED,
          replyText: TEXT,
          firstRepliedAt: REPLIED,
          scoreAtReply: 1,
        },
      });
    });

    it('changes nothing when the reply is stored already', () => {
      const stored = row({ repliedAt: REPLIED, replyText: TEXT });

      expect(appStoreReplyChanges(stored, served(), 1)).toEqual({});
    });

    it('takes an edited reply and leaves the first reply facts alone', () => {
      const edited = served({
        text: 'Fixed in 3.6.',
        repliedAt: new Date('2026-09-08T09:00:00.000Z'),
      });

      expect(
        appStoreReplyChanges(
          row({ repliedAt: REPLIED, replyText: TEXT }),
          edited,
          1,
        ),
      ).toEqual({
        review: { repliedAt: edited.repliedAt, replyText: 'Fixed in 3.6.' },
      });
    });

    it('never stores a reply date before the review date', () => {
      const early = served({ repliedAt: new Date('2026-09-04T09:00:00.000Z') });

      expect(appStoreReplyChanges(row(), early, 1)).toEqual({
        review: { repliedAt: REVIEWED, replyText: TEXT },
      });
    });

    it('settles on that date instead of writing it every day', () => {
      const early = served({ repliedAt: new Date('2026-09-04T09:00:00.000Z') });

      expect(
        appStoreReplyChanges(
          row({ repliedAt: REVIEWED, replyText: TEXT }),
          early,
          1,
        ),
      ).toEqual({});
    });

    it("takes the reply's own date for a review without one, and no facts", () => {
      expect(
        appStoreReplyChanges(row({ reviewedAt: null }), served(), 1),
      ).toEqual({ review: { repliedAt: REPLIED, replyText: TEXT } });
    });

    it('leaves the facts unknown when the customer changed the stars', () => {
      expect(appStoreReplyChanges(row(), served(), 4)).toEqual({
        review: { repliedAt: REPLIED, replyText: TEXT },
      });
    });

    it('ignores a reply that was withdrawn here', () => {
      const withdrawn = posted({
        postedAt: null,
        postedText: null,
        postState: null,
      });

      expect(
        appStoreReplyChanges(
          { ...withdrawn, repliedAt: null, replyText: null },
          served(),
          1,
        ),
      ).toEqual({});
    });

    it('takes a new reply written after a withdraw', () => {
      const withdrawn = row({
        reply: {
          postedAt: null,
          postedText: null,
          postState: null,
          storeResponseId: 'resp-1',
        },
      });

      expect(
        appStoreReplyChanges(withdrawn, served({ responseId: 'resp-2' }), 1),
      ).toMatchObject({ review: { repliedAt: REPLIED, replyText: TEXT } });
    });
  });

  describe('for a reply posted from here', () => {
    it('marks a pending post as published', () => {
      expect(appStoreReplyChanges(posted(), served(), 1)).toEqual({
        reply: { postState: 'published' },
      });
    });

    it('changes nothing for a post already known as published', () => {
      expect(
        appStoreReplyChanges(posted({ postState: 'published' }), served(), 1),
      ).toEqual({});
    });

    it('leaves a post alone that Apple still holds back', () => {
      expect(
        appStoreReplyChanges(posted(), served({ state: 'PENDING_PUBLISH' }), 1),
      ).toEqual({});
    });

    it('takes a post with other white space as the same text', () => {
      const spaced = served({ text: ' Fixed in 3.5,\n\nplease  update. ' });

      expect(appStoreReplyChanges(posted(), spaced, 1)).toEqual({
        reply: { postState: 'published' },
      });
    });

    it('ignores an older text Apple still lists after a post', () => {
      const older = served({
        text: 'We are looking into it.',
        repliedAt: afterPost(-CLOCK_SLACK_MS - 1),
      });

      expect(appStoreReplyChanges(posted(), older, 1)).toEqual({});
    });

    it.each([-CLOCK_SLACK_MS, 86_400_000])(
      'takes a reply written in App Store Connect %i ms from a post over it',
      (ms) => {
        const replaced = served({ text: 'See 3.6.', repliedAt: afterPost(ms) });

        expect(appStoreReplyChanges(posted(), replaced, 1)).toEqual({
          review: { repliedAt: replaced.repliedAt, replyText: 'See 3.6.' },
          reply: REPLY_UNPOSTED,
        });
      },
    );
  });
});
