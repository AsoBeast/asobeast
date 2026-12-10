import {
  DAMPING_MIN_GAP_HOURS,
  DampedRow,
  firedLifecycle,
  missedOnEarlierDay,
  returnsOnConsecutiveDays,
} from './action-damping';

const NOW = new Date('2026-07-30T03:00:00.000Z');
const DAY_MS = 86_400_000;
const daysAgo = (days: number, from = NOW) =>
  new Date(from.getTime() - days * DAY_MS);

const row = (overrides: Partial<DampedRow> = {}): DampedRow => ({
  status: 'RESOLVED',
  lastSeenAt: daysAgo(1),
  resolvedAt: daysAgo(3),
  verifiedAt: null,
  closedAt: null,
  snoozedUntil: null,
  reopenCount: 0,
  missedSince: null,
  ...overrides,
});

describe('missedOnEarlierDay', () => {
  it.each([
    ['no mark', null, NOW, false],
    ['the same UTC day', new Date('2026-07-30T01:00:00.000Z'), NOW, false],
    [
      'the day before, three hours apart',
      new Date('2026-07-29T23:59:00.000Z'),
      NOW,
      false,
    ],
    [
      'the day before, two minutes apart',
      new Date('2026-07-29T23:59:00.000Z'),
      new Date('2026-07-30T00:01:00.000Z'),
      false,
    ],
    [
      'the day before, exactly twelve hours apart',
      new Date('2026-07-29T15:00:00.000Z'),
      NOW,
      true,
    ],
    [
      'the day before, a minute short of twelve hours',
      new Date('2026-07-29T15:01:00.000Z'),
      NOW,
      false,
    ],
    ['ten days before', new Date('2026-07-20T03:00:00.000Z'), NOW, true],
  ])('reads %s', (_name, missedSince, now, expected) => {
    expect(missedOnEarlierDay({ missedSince }, now)).toBe(expected);
  });

  it('exports the gap', () => {
    expect(DAMPING_MIN_GAP_HOURS).toBe(12);
  });
});

describe('returnsOnConsecutiveDays', () => {
  it('returns a resolved row last seen yesterday after its resolve', () => {
    expect(returnsOnConsecutiveDays(row(), NOW)).toBe(true);
  });

  it.each([
    ['two days ago', daysAgo(2)],
    ['today', daysAgo(0)],
  ])('does not return a row last seen %s', (_name, lastSeenAt) => {
    expect(returnsOnConsecutiveDays(row({ lastSeenAt }), NOW)).toBe(false);
  });

  it('returns a row last seen two minutes before midnight, with no hour gap', () => {
    expect(
      returnsOnConsecutiveDays(
        row({ lastSeenAt: new Date('2026-07-29T23:59:00.000Z') }),
        new Date('2026-07-30T00:01:00.000Z'),
      ),
    ).toBe(true);
  });

  it('does not return a row last seen yesterday before it resolved', () => {
    expect(
      returnsOnConsecutiveDays(
        row({
          lastSeenAt: new Date('2026-07-29T03:00:00.000Z'),
          resolvedAt: new Date('2026-07-29T04:00:00.000Z'),
        }),
        NOW,
      ),
    ).toBe(false);
  });

  it('reads the verification of a verified done row the same way', () => {
    const done = { status: 'DONE' as const, resolvedAt: null };
    expect(
      returnsOnConsecutiveDays(row({ ...done, verifiedAt: daysAgo(3) }), NOW),
    ).toBe(true);
    expect(
      returnsOnConsecutiveDays(
        row({
          ...done,
          lastSeenAt: new Date('2026-07-29T03:00:00.000Z'),
          verifiedAt: new Date('2026-07-29T04:00:00.000Z'),
        }),
        NOW,
      ),
    ).toBe(false);
  });

  it('counts only the consecutive day when neither close is stored', () => {
    expect(returnsOnConsecutiveDays(row({ resolvedAt: null }), NOW)).toBe(true);
    expect(
      returnsOnConsecutiveDays(
        row({ resolvedAt: null, lastSeenAt: daysAgo(2) }),
        NOW,
      ),
    ).toBe(false);
  });
});

describe('firedLifecycle', () => {
  const reopen = { kind: 'reopen', status: 'OPEN', reopenCount: 1 };

  it.each([
    [
      'an open row',
      row({ status: 'OPEN', resolvedAt: null }),
      { kind: 'refresh', status: 'OPEN' },
    ],
    [
      'a resolved row not returning',
      row({ lastSeenAt: daysAgo(4) }),
      { kind: 'touch' },
    ],
    ['a resolved row returning', row(), reopen],
    [
      'a verified done row not returning',
      row({
        status: 'DONE',
        resolvedAt: null,
        verifiedAt: daysAgo(3),
        lastSeenAt: daysAgo(4),
      }),
      { kind: 'touch' },
    ],
    [
      'a verified done row returning',
      row({ status: 'DONE', resolvedAt: null, verifiedAt: daysAgo(3) }),
      reopen,
    ],
    [
      'an unverified done row closed 13 days ago',
      row({
        status: 'DONE',
        resolvedAt: null,
        closedAt: daysAgo(13),
        lastSeenAt: daysAgo(4),
      }),
      { kind: 'touch' },
    ],
    [
      'an unverified done row closed 14 days ago',
      row({
        status: 'DONE',
        resolvedAt: null,
        closedAt: daysAgo(14),
        lastSeenAt: daysAgo(4),
      }),
      reopen,
    ],
    [
      'a dismissed row',
      row({ status: 'DISMISSED', resolvedAt: null }),
      { kind: 'touch' },
    ],
    [
      'an expired snooze',
      row({ status: 'SNOOZED', resolvedAt: null, snoozedUntil: daysAgo(1) }),
      { kind: 'refresh', status: 'OPEN' },
    ],
  ])('judges %s', (_name, stored, expected) => {
    expect(firedLifecycle(stored, NOW)).toEqual(expected);
  });
});
