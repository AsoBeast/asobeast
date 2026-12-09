import { newestPerDay } from './days';

const capture = (iso: string, label: string) => ({
  capturedAt: new Date(iso),
  label,
});

describe('newestPerDay', () => {
  it('keeps the newest capture of each UTC day, oldest day first', () => {
    const rows = [
      capture('2026-07-11T08:00:00Z', 'second day'),
      capture('2026-07-10T20:00:00Z', 'first day late'),
      capture('2026-07-10T06:00:00Z', 'first day early'),
    ];

    expect(newestPerDay(rows)).toEqual([
      ['2026-07-10', rows[1]],
      ['2026-07-11', rows[0]],
    ]);
  });

  it('counts a capture at 23:59:59 UTC to its own day', () => {
    const rows = [
      capture('2026-07-10T23:59:59Z', 'late'),
      capture('2026-07-11T00:00:00Z', 'midnight'),
    ];

    expect(newestPerDay(rows).map(([day]) => day)).toEqual([
      '2026-07-10',
      '2026-07-11',
    ]);
  });

  it('answers nothing for no rows', () => {
    expect(newestPerDay([])).toEqual([]);
  });
});
