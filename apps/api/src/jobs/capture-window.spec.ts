import { addUtcDays, CHECK_FRESH_DAYS } from '@asobeast/shared';
import { captureDayFloor, captureWindowStart } from './capture-window';

describe('captureWindowStart', () => {
  it.each([
    [
      'after the trigger of the day',
      '2026-12-07T03:00:00.000Z',
      '2026-12-07T09:00:00.000Z',
      '2026-12-07T00:00:00.000Z',
    ],
    [
      'before the trigger of the day',
      '2026-12-06T03:00:00.000Z',
      '2026-12-07T01:00:00.000Z',
      '2026-12-06T03:00:00.000Z',
    ],
    [
      'a trigger late in the day',
      '2026-12-06T23:00:00.000Z',
      '2026-12-06T23:30:00.000Z',
      '2026-12-06T00:00:00.000Z',
    ],
  ])(
    'starts %s at the earlier of the trigger and the UTC day',
    (_, trigger, now, expected) => {
      expect(
        captureWindowStart(new Date(trigger), new Date(now)).toISOString(),
      ).toBe(expected);
    },
  );
});

describe('captureDayFloor', () => {
  it.each(['2026-12-13T00:30:00.000Z', '2026-12-13T23:59:59.999Z'])(
    'leaves room at %s for a position copied on its last fresh day across midnight',
    (since) => {
      expect(captureDayFloor(new Date(since))).toBe(
        addUtcDays('2026-12-13', -(CHECK_FRESH_DAYS + 1)),
      );
    },
  );
});
