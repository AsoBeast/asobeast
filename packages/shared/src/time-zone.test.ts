import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLOCK_FORMATS, isClockFormat, isValidTimeZone } from './time-zone';

describe('isValidTimeZone', () => {
  it.each([
    'UTC',
    'Europe/Warsaw',
    'America/Argentina/Buenos_Aires',
    'Asia/Kathmandu',
  ])('accepts %s, a zone a browser reports', (zone) => {
    expect(isValidTimeZone(zone)).toBe(true);
  });

  it.each(['utc', 'Utc', 'europe/warsaw'])(
    'accepts %s in any letter case, as the engine does',
    (zone) => {
      expect(isValidTimeZone(zone)).toBe(true);
    },
  );

  it.each([
    undefined,
    null,
    '',
    'Etc/Unknown',
    '+0200',
    '-07',
    'EST',
    'Mars/Olympus',
    'Europe/Warsaw; path=/',
    `Europe/${'x'.repeat(60)}`,
  ])('refuses %s, which is not an IANA zone', (value) => {
    expect(isValidTimeZone(value)).toBe(false);
  });

  describe('past the length limit', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('refuses a zone before the engine reads it', () => {
      const engine = vi.spyOn(Intl, 'DateTimeFormat');

      expect(isValidTimeZone(`Europe/${'x'.repeat(58)}`)).toBe(false);
      expect(isValidTimeZone(`Europe/${'x'.repeat(57)}`)).toBe(false);
      expect(engine).toHaveBeenCalledTimes(1);
    });
  });
});

describe('CLOCK_FORMATS', () => {
  it('offers a 12 and a 24 hour clock', () => {
    expect(CLOCK_FORMATS).toEqual(['12h', '24h']);
  });
});

describe('isClockFormat', () => {
  it.each(['12h', '24h'])('accepts %s', (value) => {
    expect(isClockFormat(value)).toBe(true);
  });

  it.each(['12', '24', 'h23', '', null, undefined, 24])(
    'refuses %s',
    (value) => {
      expect(isClockFormat(value)).toBe(false);
    },
  );
});
