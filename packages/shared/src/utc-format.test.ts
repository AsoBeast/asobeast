import { describe, expect, it } from 'vitest';
import {
  formatInstantIn,
  formatUtcDate,
  formatUtcDateRange,
  formatUtcInstant,
  formatWallClock,
  utcOffsetLabel,
} from './utc-format';

describe('formatUtcDate', () => {
  it.each([
    ['2026-10-24', '24 Oct 2026'],
    ['2026-10-24T03:10:00.000Z', '24 Oct 2026'],
    ['2026-03-05', '5 Mar 2026'],
    ['yesterday', 'yesterday'],
    ['2026-13-05', '2026-13-05'],
    ['2026-02-31', '2026-02-31'],
    ['2028-02-29', '29 Feb 2028'],
    ['2027-02-29', '2027-02-29'],
    ['2026-10-24T03:10:00+05:00', '2026-10-24T03:10:00+05:00'],
    ['2026-10-24 trailing', '2026-10-24 trailing'],
  ])('prints %s as %s', (input, expected) => {
    expect(formatUtcDate(input)).toBe(expected);
  });
});

describe('formatUtcDateRange', () => {
  it.each([
    ['2026-10-24', '2026-10-24', '24 Oct 2026'],
    ['2026-10-23', '2026-10-24', '23 to 24 Oct 2026'],
    ['2026-09-30', '2026-10-02', '30 Sep to 2 Oct 2026'],
    ['2025-12-28', '2026-01-03', '28 Dec 2025 to 3 Jan 2026'],
    [
      '2026-10-23T22:00:00.000Z',
      '2026-10-24T04:12:00.000Z',
      '23 to 24 Oct 2026',
    ],
    ['2026-10-24T01:00:00.000Z', '2026-10-24T09:00:00.000Z', '24 Oct 2026'],
    ['soon', '2026-10-24', 'soon to 2026-10-24'],
    ['2026-02-30', '2026-03-02', '2026-02-30 to 2026-03-02'],
  ])('prints %s and %s as %s', (from, to, expected) => {
    expect(formatUtcDateRange(from, to)).toBe(expected);
  });
});

describe('formatUtcInstant', () => {
  it.each([
    ['2026-10-24T03:10:00.000Z', '24 Oct 2026, 03:10 UTC'],
    ['2026-10-24', '2026-10-24'],
    ['now', 'now'],
    ['2026-10-24T03:10Z', '24 Oct 2026, 03:10 UTC'],
    ['2026-10-24T03:10:00+05:00', '2026-10-24T03:10:00+05:00'],
    ['2026-10-24T24:10:00.000Z', '2026-10-24T24:10:00.000Z'],
    ['2026-10-24T03:60:00.000Z', '2026-10-24T03:60:00.000Z'],
    ['2026-10-24T03:10:99Z', '2026-10-24T03:10:99Z'],
    ['2026-10-24T03:10:60.000Z', '2026-10-24T03:10:60.000Z'],
    ['2026-10-24T03:10:59.999Z', '24 Oct 2026, 03:10 UTC'],
  ])('prints %s as %s', (input, expected) => {
    expect(formatUtcInstant(input)).toBe(expected);
  });
});

describe('formatInstantIn', () => {
  it.each([
    ['2026-07-11T08:05:00.000Z', 'Europe/Warsaw', '11 Jul 2026, 10:05 UTC+2'],
    ['2026-01-11T08:05:00.000Z', 'Europe/Warsaw', '11 Jan 2026, 09:05 UTC+1'],
    ['2026-10-25T00:59:59.999Z', 'Europe/Warsaw', '25 Oct 2026, 02:59 UTC+2'],
    ['2026-10-25T01:00:00.000Z', 'Europe/Warsaw', '25 Oct 2026, 02:00 UTC+1'],
    [
      '2026-07-11T08:05:00.000Z',
      'Asia/Kathmandu',
      '11 Jul 2026, 13:50 UTC+5:45',
    ],
    [
      '2026-07-11T01:05:00.000Z',
      'America/St_Johns',
      '10 Jul 2026, 22:35 UTC-2:30',
    ],
    [
      '2026-12-31T23:30:00.000Z',
      'Pacific/Kiritimati',
      '1 Jan 2027, 13:30 UTC+14',
    ],
    [
      '2027-01-01T03:30:00.000Z',
      'America/Los_Angeles',
      '31 Dec 2026, 19:30 UTC-8',
    ],
    ['2026-07-10T22:00:00.000Z', 'Europe/Warsaw', '11 Jul 2026, 00:00 UTC+2'],
    ['2026-07-11T08:05:00.000Z', 'UTC', '11 Jul 2026, 08:05 UTC'],
    ['2026-01-11T08:05:00.000Z', 'Europe/London', '11 Jan 2026, 08:05 UTC'],
    ['2026-07-11T08:05Z', 'Asia/Tokyo', '11 Jul 2026, 17:05 UTC+9'],
  ])('prints %s in %s as %s', (iso, zone, expected) => {
    expect(formatInstantIn(iso, zone, '24h')).toBe(expected);
  });

  it.each([
    ['2026-07-11T08:05:00.000Z', '11 Jul 2026, 10:05 AM UTC+2'],
    ['2026-07-11T10:00:00.000Z', '11 Jul 2026, 12:00 PM UTC+2'],
    ['2026-07-10T22:30:00.000Z', '11 Jul 2026, 12:30 AM UTC+2'],
    ['2026-07-11T19:05:00.000Z', '11 Jul 2026, 9:05 PM UTC+2'],
  ])('prints %s on a 12 hour clock as %s', (iso, expected) => {
    expect(formatInstantIn(iso, 'Europe/Warsaw', '12h')).toBe(expected);
  });

  it.each(['now', '2026-10-24', '2026-02-31T03:10:00.000Z'])(
    'leaves %s, which names no instant, as it is',
    (value) => {
      expect(formatInstantIn(value, 'Europe/Warsaw', '24h')).toBe(value);
    },
  );
});

describe('formatInstantIn for a zone this runtime cannot read', () => {
  it.each(['Mars/Olympus', ''])('words the instant in UTC for "%s"', (zone) => {
    expect(formatInstantIn('2026-07-11T08:05:00.000Z', zone, '24h')).toBe(
      '11 Jul 2026, 08:05 UTC',
    );
  });
});

describe('utcOffsetLabel', () => {
  it.each([
    [0, 'UTC'],
    [120, 'UTC+2'],
    [345, 'UTC+5:45'],
    [-150, 'UTC-2:30'],
    [-480, 'UTC-8'],
    [-30, 'UTC-0:30'],
  ])('words %s minutes as %s', (minutes, expected) => {
    expect(utcOffsetLabel(minutes)).toBe(expected);
  });
});

describe('formatWallClock', () => {
  const at = (hours: number, minutes: number) =>
    new Date(Date.UTC(2026, 6, 11, hours, minutes));

  it.each([
    [0, 5, '00:05', '12:05 AM'],
    [9, 30, '09:30', '9:30 AM'],
    [12, 0, '12:00', '12:00 PM'],
    [23, 59, '23:59', '11:59 PM'],
  ])('words %s:%s as %s and %s', (hours, minutes, full, half) => {
    expect(formatWallClock(at(hours, minutes), '24h')).toBe(full);
    expect(formatWallClock(at(hours, minutes), '12h')).toBe(half);
  });
});
