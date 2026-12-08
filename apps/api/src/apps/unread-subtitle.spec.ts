import { settledBaseline, subtitleIsUnread } from './unread-subtitle';

const unread = { subtitle: null, subtitleUnread: true };
const read = (subtitle: string | null) => ({ subtitle, subtitleUnread: false });

describe('subtitleIsUnread', () => {
  it.each([
    ['the page did not answer', { subtitleUnavailable: true }],
    ['the page answered in another localization', { subtitleForeign: true }],
  ])('reads the subtitle as unknown when %s', (_case, listing) => {
    expect(subtitleIsUnread(listing)).toBe(true);
  });

  it.each([
    ['a page that answered without a subtitle', { subtitleUnavailable: false }],
    [
      'a subtitle filled in for a page in another localization',
      { subtitleForeign: true, subtitle: 'Daily routines' },
    ],
    [
      'a known subtitle kept for a page that did not answer',
      { subtitleUnavailable: true, subtitle: 'Daily routines' },
    ],
  ])('reads %s as known', (_case, listing) => {
    expect(subtitleIsUnread(listing)).toBe(false);
  });
});

describe('settledBaseline', () => {
  it('takes the new subtitle as the baseline of a subtitle that was never read', () => {
    expect(settledBaseline(unread, read('Daily routines'))).toEqual({
      ...unread,
      subtitle: 'Daily routines',
    });
  });

  it('records no subtitle change when the new subtitle could not be read', () => {
    expect(settledBaseline(read('Wrong line'), unread)).toEqual(read(null));
  });

  it('keeps a subtitle that was read empty as it is', () => {
    const previous = read(null);

    expect(settledBaseline(previous, read('Daily routines'))).toBe(previous);
  });

  it('answers no baseline for a first capture', () => {
    expect(settledBaseline(null, read('Daily routines'))).toBeNull();
  });
});
