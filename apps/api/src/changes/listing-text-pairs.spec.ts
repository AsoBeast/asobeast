import {
  BACKFILL_WINDOW_BUFFER_DAYS,
  type BackfillGateState,
  type SnapshotCandidate,
  matchesStoredLength,
  pairEventSnapshots,
  parseStoredLength,
  shouldBackfillApp,
  snapshotWindowStart,
} from './listing-text-pairs';

const candidate = (
  text: string | null,
  capturedAt = new Date('2026-12-01T00:00:00.000Z'),
  id = 'snap_1',
): SnapshotCandidate => ({ id, capturedAt, text });

describe('snapshotWindowStart', () => {
  const now = new Date('2026-12-20T03:00:00.000Z');

  it('returns null when snapshot retention is disabled', () => {
    expect(snapshotWindowStart(0, now)).toBeNull();
  });

  it('subtracts retention days plus the two day buffer from now', () => {
    const start = snapshotWindowStart(180, now);
    const expectedMs =
      now.getTime() - (180 + BACKFILL_WINDOW_BUFFER_DAYS) * 24 * 60 * 60 * 1000;

    expect(start).toEqual(new Date(expectedMs));
  });
});

describe('shouldBackfillApp', () => {
  const t1 = new Date('2026-12-01T00:00:00.000Z');
  const t2 = new Date('2026-12-02T00:00:00.000Z');
  const t3 = new Date('2026-12-03T00:00:00.000Z');

  it('skips an app without snapshots', () => {
    const state: BackfillGateState = {
      latestSnapshotAt: null,
      latestTextAt: null,
      hasUnlinkedEventInWindow: true,
    };

    expect(shouldBackfillApp(state)).toBe(false);
  });

  it('runs when the app has snapshots and no stored listing texts yet', () => {
    expect(
      shouldBackfillApp({
        latestSnapshotAt: t1,
        latestTextAt: null,
        hasUnlinkedEventInWindow: false,
      }),
    ).toBe(true);
  });

  it('runs when a snapshot is newer than the newest stored listing text', () => {
    expect(
      shouldBackfillApp({
        latestSnapshotAt: t2,
        latestTextAt: t1,
        hasUnlinkedEventInWindow: false,
      }),
    ).toBe(true);
  });

  it('skips when stored texts are at least as new as the newest snapshot and no unlinked event exists in the window', () => {
    expect(
      shouldBackfillApp({
        latestSnapshotAt: t1,
        latestTextAt: t1,
        hasUnlinkedEventInWindow: false,
      }),
    ).toBe(false);
    expect(
      shouldBackfillApp({
        latestSnapshotAt: t1,
        latestTextAt: t2,
        hasUnlinkedEventInWindow: false,
      }),
    ).toBe(false);
  });

  it('runs when stored texts are up to date but an unlinked text event remains in the window', () => {
    expect(
      shouldBackfillApp({
        latestSnapshotAt: t1,
        latestTextAt: t3,
        hasUnlinkedEventInWindow: true,
      }),
    ).toBe(true);
  });
});

describe('parseStoredLength', () => {
  it('parses non-negative integer strings including zero', () => {
    expect(parseStoredLength('0')).toBe(0);
    expect(parseStoredLength('3697')).toBe(3697);
  });

  it('rejects null, blank, negative, decimal, non-numeric and unsafe values', () => {
    expect(parseStoredLength(null)).toBeNull();
    expect(parseStoredLength('')).toBeNull();
    expect(parseStoredLength('   ')).toBeNull();
    expect(parseStoredLength('-1')).toBeNull();
    expect(parseStoredLength('12.5')).toBeNull();
    expect(parseStoredLength('abc')).toBeNull();
    expect(parseStoredLength('99999999999999999999')).toBeNull();
  });
});

describe('matchesStoredLength', () => {
  it('matches UTF-16 length including Cyrillic and surrogate pair emoji', () => {
    const unicode = 'Привет 🚀';
    expect(unicode.length).toBe(9);
    expect(matchesStoredLength(candidate(unicode), '9')).toBe(true);
    expect(matchesStoredLength(candidate(unicode), '8')).toBe(false);
  });

  it('matches an empty string against zero only', () => {
    expect(matchesStoredLength(candidate(''), '0')).toBe(true);
    expect(matchesStoredLength(candidate(''), null)).toBe(false);
    expect(matchesStoredLength(candidate(null), '0')).toBe(false);
  });

  it('returns false when candidate or stored length is missing', () => {
    expect(matchesStoredLength(null, '5')).toBe(false);
    expect(matchesStoredLength(candidate('hello'), null)).toBe(false);
    expect(matchesStoredLength(candidate('hello'), '4')).toBe(false);
  });
});

describe('pairEventSnapshots', () => {
  const at = new Date('2026-12-05T00:00:00.000Z');
  const beforeAt = new Date('2026-12-04T00:00:00.000Z');

  it('links both sides when both candidates exist and match stored UTF-16 lengths', () => {
    const afterText = 'Привет 🚀!';
    const paired = pairEventSnapshots(
      {
        field: 'description',
        before: String('Old desc!'.length),
        after: String(afterText.length),
        capturedAt: at,
      },
      candidate(afterText, at, 's2'),
      candidate('Old desc!', beforeAt, 's1'),
    );

    expect(paired).toEqual({
      beforeText: 'Old desc!',
      afterText,
    });
  });

  it('links the after side alone when the before snapshot is gone', () => {
    const paired = pairEventSnapshots(
      {
        field: 'description',
        before: '100',
        after: '11',
        capturedAt: at,
      },
      candidate('New version', at, 's2'),
      null,
    );

    expect(paired).toEqual({
      beforeText: null,
      afterText: 'New version',
    });
  });

  it('links the after side alone when the before candidate length does not match', () => {
    const paired = pairEventSnapshots(
      {
        field: 'summary',
        before: '50',
        after: '10',
        capturedAt: at,
      },
      candidate('New short!', at, 's2'),
      candidate('Different', beforeAt, 's1'),
    );

    expect(paired).toEqual({
      beforeText: null,
      afterText: 'New short!',
    });
  });

  it('links the after side alone when event.before is null even if a before candidate exists', () => {
    const paired = pairEventSnapshots(
      {
        field: 'summary',
        before: null,
        after: '5',
        capturedAt: at,
      },
      candidate('First', at, 's2'),
      candidate('', beforeAt, 's1'),
    );

    expect(paired).toEqual({
      beforeText: null,
      afterText: 'First',
    });
  });

  it('links an empty after text when event.after is zero and event.before is null', () => {
    const paired = pairEventSnapshots(
      {
        field: 'summary',
        before: null,
        after: '0',
        capturedAt: at,
      },
      candidate('', at, 's2'),
      null,
    );

    expect(paired).toEqual({
      beforeText: null,
      afterText: '',
    });
  });

  it('links nothing when the after candidate is missing or does not match', () => {
    expect(
      pairEventSnapshots(
        { field: 'description', before: '5', after: '5', capturedAt: at },
        null,
        candidate('Older', beforeAt, 's1'),
      ),
    ).toBeNull();

    expect(
      pairEventSnapshots(
        { field: 'description', before: '5', after: '10', capturedAt: at },
        candidate('Short', at, 's2'),
        candidate('Older', beforeAt, 's1'),
      ),
    ).toBeNull();
  });

  it('links nothing when event.after is null or after candidate text is null', () => {
    expect(
      pairEventSnapshots(
        { field: 'summary', before: '5', after: null, capturedAt: at },
        candidate('', at, 's2'),
        candidate('Older', beforeAt, 's1'),
      ),
    ).toBeNull();

    expect(
      pairEventSnapshots(
        { field: 'summary', before: '5', after: '0', capturedAt: at },
        candidate(null, at, 's2'),
        candidate('Older', beforeAt, 's1'),
      ),
    ).toBeNull();
  });

  it('links nothing for a non-text field', () => {
    expect(
      pairEventSnapshots(
        { field: 'title', before: '3', after: '3', capturedAt: at },
        candidate('New', at, 's2'),
        candidate('Old', beforeAt, 's1'),
      ),
    ).toBeNull();
  });
});
