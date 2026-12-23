import { isPostReplaced } from './replaced-play-post';

const POSTED_AT = new Date('2026-12-01T10:00:00.000Z');
const later = (ms: number) => new Date(POSTED_AT.getTime() + ms);
const post = { postedAt: POSTED_AT, postedText: 'Thanks, fixed.' };

describe('isPostReplaced', () => {
  it('sees another text written after the post', () => {
    expect(
      isPostReplaced(post, {
        replyText: 'Please call us.',
        repliedAt: later(120_000),
      }),
    ).toBe(true);
  });

  it.each([
    ['the posted text with other spaces', 'Thanks,  fixed.\n', 120_000],
    ['an older answer google still shows', 'An older answer.', -3_600_000],
    ['a date within the clock difference', 'Thanks, fixed', 30_000],
  ])('keeps the post for %s', (_, replyText, age) => {
    expect(isPostReplaced(post, { replyText, repliedAt: later(age) })).toBe(
      false,
    );
  });

  it('keeps a post while the page shows no reply', () => {
    expect(isPostReplaced(post, {})).toBe(false);
  });

  it('has nothing to say without a post', () => {
    const served = { replyText: 'Hello', repliedAt: later(120_000) };

    expect(isPostReplaced(null, served)).toBe(false);
    expect(isPostReplaced({ postedAt: null, postedText: null }, served)).toBe(
      false,
    );
  });
});
