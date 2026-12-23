import type { AnsweredRow, StoreReplyChanges } from './app-store-reply-changes';
import { REPLY_UNPOSTED, REVIEW_UNANSWERED } from './reply-resets';
import { firstReplyFacts } from './review-reply-facts';
import { appStoreReplyFound, playReplyFound } from './store-reply-found';

const REVIEWED = new Date('2026-09-05T15:12:00.000Z');
const REPLIED = new Date('2026-09-06T09:00:00.000Z');
const LATER = new Date('2026-09-08T09:00:00.000Z');
const OURS = 'Fixed in 3.5, please update.';
const THEIRS = 'A teammate answered this.';
const POSTING = 'A text nobody has seen yet.';

interface ServedReply {
  text: string;
  at?: Date;
}

const row = (overrides: Partial<AnsweredRow> = {}): AnsweredRow => ({
  score: 1,
  reviewedAt: REVIEWED,
  repliedAt: null,
  replyText: null,
  withdrawnResponseId: null,
  reply: null,
  ...overrides,
});

const answered = (overrides: Partial<AnsweredRow> = {}): AnsweredRow =>
  row({ repliedAt: REPLIED, replyText: OURS, ...overrides });

const posted = (
  overrides: Partial<NonNullable<AnsweredRow['reply']>> = {},
): AnsweredRow =>
  answered({
    reply: {
      postedAt: REPLIED,
      postedText: OURS,
      postState: 'published',
      storeResponseId: 'resp-1',
      ...overrides,
    },
  });

const onAppStore = (
  stored: AnsweredRow,
  served: (ServedReply & { responseId?: string }) | null,
  posting = POSTING,
): StoreReplyChanges | null =>
  appStoreReplyFound(
    stored,
    {
      rating: stored.score,
      reply: served && {
        responseId: served.responseId ?? 'resp-9',
        text: served.text,
        repliedAt: served.at ?? LATER,
        state: 'PUBLISHED',
      },
    },
    posting,
  );

const onPlay = (
  stored: AnsweredRow,
  served: ServedReply | null,
  posting = POSTING,
): StoreReplyChanges | null =>
  playReplyFound(
    stored,
    served && { replyText: served.text, lastEdited: served.at ?? LATER },
    posting,
  );

describe.each([
  ['appStoreReplyFound', onAppStore],
  ['playReplyFound', onPlay],
])('%s', (_, found) => {
  it('finds nothing when nothing was stored and nothing is served', () => {
    expect(found(row(), null)).toBeNull();
  });

  it('finds the first reply of a review with its first reply facts', () => {
    expect(found(row(), { text: THEIRS })).toEqual({
      review: {
        repliedAt: LATER,
        replyText: THEIRS,
        firstRepliedAt: LATER,
        scoreAtReply: 1,
      },
    });
  });

  it('finds another reply and leaves the first reply facts alone', () => {
    expect(found(answered(), { text: THEIRS })).toEqual({
      review: { repliedAt: LATER, replyText: THEIRS },
    });
  });

  it('knows the stored text with other white space', () => {
    const text = ` ${OURS.replace(' ', '\n\n')} `;

    expect(found(answered(), { text })).toBeNull();
  });

  it('loses nothing when the store holds the text about to be sent', () => {
    expect(found(row(), { text: POSTING })).toBeNull();
  });

  it('knows the text posted last while an older one is stored', () => {
    const stored = { ...posted(), replyText: 'An older reply' };

    expect(found(stored, { text: OURS })).toBeNull();
  });

  it('finds that a known reply was removed', () => {
    expect(found(answered(), null)).toEqual({ review: REVIEW_UNANSWERED });
  });

  it('finds that its own published reply was removed', () => {
    expect(found(posted(), null)).toEqual({
      review: REVIEW_UNANSWERED,
      reply: REPLY_UNPOSTED,
    });
  });

  it('waits for its own pending reply to show', () => {
    expect(found(posted({ postState: 'pending' }), null)).toBeNull();
  });

  it('finds that its own reply was replaced', () => {
    expect(found(posted(), { text: THEIRS })).toEqual({
      review: { repliedAt: LATER, replyText: THEIRS },
      reply: REPLY_UNPOSTED,
    });
  });
});

describe('playReplyFound by date', () => {
  const inThatSecond = new Date(REPLIED.getTime() + 999);

  it('knows another text in the second of the stored reply', () => {
    expect(onPlay(answered(), { text: THEIRS, at: inThatSecond })).toBeNull();
  });

  it('knows another text in the second of its own post', () => {
    const stored = { ...posted(), repliedAt: REVIEWED };

    expect(onPlay(stored, { text: THEIRS, at: inThatSecond })).toBeNull();
  });

  it('finds another text one second later', () => {
    const at = new Date(REPLIED.getTime() + 1_000);

    expect(onPlay(answered(), { text: THEIRS, at })).toEqual({
      review: { repliedAt: at, replyText: THEIRS },
    });
  });

  it('leaves the first reply facts to their own rule', () => {
    const editedSince = row({ reviewedAt: LATER });

    expect(firstReplyFacts(REPLIED, [editedSince])).toBeUndefined();
    expect(onPlay(editedSince, { text: THEIRS, at: REPLIED })).toEqual({
      review: { repliedAt: REPLIED, replyText: THEIRS },
    });
  });
});

describe('appStoreReplyFound by the rule of the sync', () => {
  it('knows a withdrawn response apple still lists', () => {
    const withdrawn = row({
      reply: {
        postedAt: null,
        postedText: null,
        postState: null,
        storeResponseId: 'resp-1',
      },
    });

    expect(
      onAppStore(withdrawn, { text: OURS, responseId: 'resp-1' }),
    ).toBeNull();
  });

  it('knows an older text behind its own post', () => {
    expect(
      onAppStore(posted(), { text: 'The text before', at: REVIEWED }),
    ).toBeNull();
  });
});
