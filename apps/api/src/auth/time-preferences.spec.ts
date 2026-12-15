import {
  preferenceChanges,
  storedClockFormat,
  storedTimeZone,
} from './time-preferences';

describe('storedTimeZone', () => {
  it.each([
    ['Europe/Warsaw', 'Europe/Warsaw'],
    ['Asia/Calcutta', 'Asia/Calcutta'],
    ['UTC', 'UTC'],
    ['Mars/Olympus', null],
    [null, null],
  ])('answers %s as %s', (value, expected) => {
    expect(storedTimeZone(value)).toBe(expected);
  });
});

describe('storedClockFormat', () => {
  it.each([
    ['24h', '24h'],
    ['12h', '12h'],
    ['h23', null],
    [null, null],
  ])('answers %s as %s', (value, expected) => {
    expect(storedClockFormat(value)).toBe(expected);
  });
});

describe('preferenceChanges', () => {
  it('changes nothing for an empty request', () => {
    expect(preferenceChanges({})).toEqual({});
  });

  it('copies only the keys the request carries', () => {
    expect(preferenceChanges({ timeZone: 'UTC' })).toEqual({
      timeZone: 'UTC',
    });
  });

  it('keeps null, which clears a choice', () => {
    expect(preferenceChanges({ timeZone: null, clockFormat: '24h' })).toEqual({
      timeZone: null,
      clockFormat: '24h',
    });
  });

  it.each([
    ['utc', 'UTC'],
    ['Utc', 'UTC'],
    ['europe/warsaw', 'Europe/Warsaw'],
    ['AMERICA/NEW_YORK', 'America/New_York'],
    ['Europe/Warsaw', 'Europe/Warsaw'],
    ['Asia/Calcutta', 'Asia/Kolkata'],
    ['europe/kiev', 'Europe/Kyiv'],
    ['America/Buenos_Aires', 'America/Argentina/Buenos_Aires'],
    ['America/Argentina/Buenos_Aires', 'America/Argentina/Buenos_Aires'],
    ['asia/kolkata', 'Asia/Kolkata'],
    ['EUROPE/KYIV', 'Europe/Kyiv'],
    ['america/argentina/buenos_aires', 'America/Argentina/Buenos_Aires'],
    ['pacific/kanton', 'Pacific/Kanton'],
    ['etc/gmt+5', 'Etc/GMT+5'],
  ])('stores %s as %s, the listed spelling of the zone', (sent, stored) => {
    expect(preferenceChanges({ timeZone: sent })).toEqual({
      timeZone: stored,
    });
  });

  it('leaves out a key that is present but undefined', () => {
    expect(preferenceChanges({ clockFormat: undefined })).toEqual({});
  });
});
