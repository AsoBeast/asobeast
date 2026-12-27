import type { PrismaService } from '../prisma/prisma.service';
import { AlertMailReader, readerOf } from './alert-mail-reader';

const AUTOMATIC = { timeZone: null, clockFormat: null, detectedTimeZone: null };

describe('readerOf', () => {
  it.each([
    [
      'the chosen zone and clock',
      { timeZone: 'Europe/Warsaw', clockFormat: '12h' },
      { timeZone: 'Europe/Warsaw', clock: '12h' },
    ],
    [
      'the chosen zone over the detected one',
      { timeZone: 'Europe/Warsaw', detectedTimeZone: 'Asia/Tokyo' },
      { timeZone: 'Europe/Warsaw', clock: '24h' },
    ],
    [
      'UTC chosen on purpose over the detected zone',
      { timeZone: 'UTC', detectedTimeZone: 'Asia/Tokyo' },
      { timeZone: 'UTC', clock: '24h' },
    ],
    [
      'the detected zone on the chosen clock',
      { clockFormat: '12h', detectedTimeZone: 'Asia/Tokyo' },
      { timeZone: 'Asia/Tokyo', clock: '12h' },
    ],
    [
      'the detected zone when the chosen one is no longer readable',
      { timeZone: 'Mars/Olympus', detectedTimeZone: 'Asia/Tokyo' },
      { timeZone: 'Asia/Tokyo', clock: '24h' },
    ],
    [
      'UTC when nothing stored is readable',
      {
        timeZone: 'Mars/Olympus',
        clockFormat: 'h23',
        detectedTimeZone: 'Mars/Base',
      },
      { timeZone: 'UTC', clock: '24h' },
    ],
    ['UTC for an automatic member', {}, { timeZone: 'UTC', clock: '24h' }],
  ])('answers %s', (_case, settings, expected) => {
    expect(readerOf({ ...AUTOMATIC, ...settings })).toEqual(expected);
  });

  it('answers UTC on a 24 hour clock for an address nobody signs in with', () => {
    expect(readerOf(null)).toEqual({ timeZone: 'UTC', clock: '24h' });
  });
});

describe('AlertMailReader', () => {
  it('looks the address up the way an account stores it', async () => {
    const findFirst = jest
      .fn()
      .mockResolvedValue({ ...AUTOMATIC, detectedTimeZone: 'Asia/Tokyo' });
    const readers = new AlertMailReader({
      user: { findFirst },
    } as unknown as PrismaService);

    await expect(readers.readerFor(' Owner@Example.com ')).resolves.toEqual({
      timeZone: 'Asia/Tokyo',
      clock: '24h',
    });
    expect(findFirst).toHaveBeenCalledWith({
      where: { email: 'owner@example.com' },
      select: { timeZone: true, clockFormat: true, detectedTimeZone: true },
    });
  });
});
