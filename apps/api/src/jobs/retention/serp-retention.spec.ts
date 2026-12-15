import { SERP_DEPTH } from '@asobeast/shared';
import { RETENTION_CHUNK_ROWS } from './delete-in-chunks';
import {
  daysBetween,
  pruneSerpEntries,
  type RawClient,
  serpWindows,
} from './serp-retention';

const day = (key: string) => new Date(`${key}T00:00:00.000Z`);

describe('serpWindows', () => {
  const now = new Date('2026-07-13T09:30:00.000Z');

  it('cuts each window at UTC midnight minus its days', () => {
    expect(serpWindows(90, 30, now)).toEqual({
      cutoff: day('2026-04-14'),
      deepCutoff: day('2026-06-13'),
    });
  });

  it('answers no cutoff for a window of 0 days', () => {
    expect(serpWindows(0, 0, now)).toEqual({ cutoff: null, deepCutoff: null });
  });
});

describe('daysBetween', () => {
  it('lists every UTC day from the first up to the one before the last', () => {
    expect(daysBetween(day('2026-01-30'), day('2026-02-02'))).toEqual([
      day('2026-01-30'),
      day('2026-01-31'),
      day('2026-02-01'),
    ]);
  });

  it.each([['2026-02-02'], ['2026-02-01']])(
    'lists nothing from 2026-02-02 to %s',
    (until) => {
      expect(daysBetween(day('2026-02-02'), day(until))).toEqual([]);
    },
  );
});

describe('pruneSerpEntries', () => {
  const clientWithOldest = (oldest: Date | null) => {
    const $queryRaw = jest.fn().mockResolvedValue([{ oldest }]);
    const $executeRaw = jest.fn().mockResolvedValue(0);
    const statements = () =>
      ($executeRaw.mock.calls as [TemplateStringsArray, ...unknown[]][]).map(
        ([text, ...values]) => ({ text: text.join('?'), values }),
      );
    return {
      db: { $queryRaw, $executeRaw } as unknown as RawClient,
      $queryRaw,
      $executeRaw,
      statements,
    };
  };

  it('walks the stored days oldest first, whole days before the cutoff and rows below the top ten after it', async () => {
    const { db, statements } = clientWithOldest(day('2026-04-12'));

    await pruneSerpEntries(db, {
      cutoff: day('2026-04-14'),
      deepCutoff: day('2026-04-16'),
    });

    expect(statements().map(({ values }) => values)).toEqual([
      ['2026-04-12', 0, RETENTION_CHUNK_ROWS],
      ['2026-04-13', 0, RETENTION_CHUNK_ROWS],
      ['2026-04-14', SERP_DEPTH, RETENTION_CHUNK_ROWS],
      ['2026-04-15', SERP_DEPTH, RETENTION_CHUNK_ROWS],
    ]);
    for (const { text } of statements()) {
      expect(text).toContain('"date" = ?::date');
      expect(text).not.toContain('"date" <');
      expect(text).toMatch(/ORDER BY position\s+LIMIT/);
    }
  });

  it('deletes whole days up to the main cutoff when the deep window is longer', async () => {
    const { db, statements } = clientWithOldest(day('2026-04-12'));

    await pruneSerpEntries(db, {
      cutoff: day('2026-04-14'),
      deepCutoff: day('2026-04-13'),
    });

    expect(statements().map(({ values }) => values.slice(0, 2))).toEqual([
      ['2026-04-12', 0],
      ['2026-04-13', 0],
    ]);
  });

  it('adds up every chunk of every day', async () => {
    const { db, $executeRaw } = clientWithOldest(day('2026-04-12'));
    $executeRaw
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(2);

    await expect(
      pruneSerpEntries(db, { cutoff: day('2026-04-14'), deepCutoff: null }, 3),
    ).resolves.toBe(6);

    expect($executeRaw).toHaveBeenCalledTimes(3);
  });

  it('deletes nothing from an empty table', async () => {
    const { db, $executeRaw } = clientWithOldest(null);

    await expect(
      pruneSerpEntries(db, {
        cutoff: day('2026-04-14'),
        deepCutoff: day('2026-06-13'),
      }),
    ).resolves.toBe(0);

    expect($executeRaw).not.toHaveBeenCalled();
  });

  it('reads nothing when both windows are off', async () => {
    const { db, $queryRaw } = clientWithOldest(day('2026-04-12'));

    await expect(
      pruneSerpEntries(db, { cutoff: null, deepCutoff: null }),
    ).resolves.toBe(0);

    expect($queryRaw).not.toHaveBeenCalled();
  });
});
