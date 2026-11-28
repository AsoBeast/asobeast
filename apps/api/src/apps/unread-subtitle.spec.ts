import { settledBaseline, subtitleWasUnread } from './unread-subtitle';

const unread = { subtitle: null, raw: { subtitleUnread: true } };

describe('subtitleWasUnread', () => {
  it.each([
    [{ subtitleUnread: true }, true],
    [{ subtitleUnread: 'true' }, false],
    [{}, false],
    [null, false],
    [['subtitleUnread'], false],
    ['subtitleUnread', false],
  ])('reads %j as %s', (raw, expected) => {
    expect(subtitleWasUnread(raw)).toBe(expected);
  });
});

describe('settledBaseline', () => {
  it('takes the new subtitle as the baseline of a subtitle that was never read', () => {
    expect(settledBaseline(unread, { subtitle: 'Daily routines' })).toEqual({
      ...unread,
      subtitle: 'Daily routines',
    });
  });

  it.each([
    ['a subtitle that was read empty', { subtitle: null, raw: {} }],
    [
      'a marked snapshot whose subtitle was filled in',
      { subtitle: 'Old', raw: { subtitleUnread: true } },
    ],
  ])('keeps %s as it is', (_case, previous) => {
    expect(settledBaseline(previous, { subtitle: 'Daily routines' })).toBe(
      previous,
    );
  });

  it('answers no baseline for a first capture', () => {
    expect(settledBaseline(null, { subtitle: 'Daily routines' })).toBeNull();
  });
});
