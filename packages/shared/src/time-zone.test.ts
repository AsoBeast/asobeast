import { describe, expect, it } from 'vitest';
import { isValidTimeZone } from './time-zone';

describe('isValidTimeZone', () => {
  it.each([
    'UTC',
    'Europe/Warsaw',
    'America/Argentina/Buenos_Aires',
    'Asia/Kathmandu',
  ])('accepts %s, a zone a browser reports', (zone) => {
    expect(isValidTimeZone(zone)).toBe(true);
  });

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
});
