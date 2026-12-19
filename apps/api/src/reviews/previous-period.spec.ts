import { previousPeriod } from './previous-period';

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

describe('previousPeriod', () => {
  it.each([
    ['2026-11-19', '2026-12-19', '2026-10-19'],
    ['2026-12-19', '2026-12-19', '2026-12-18'],
    ['2024-02-29', '2024-03-01', '2024-02-27'],
  ])('puts as many days before %s as there are to %s', (from, today, start) => {
    expect(previousPeriod(day(from), day(today))).toEqual({
      from: day(start),
      before: day(from),
    });
  });

  it.each([
    ['after today', '2026-12-20'],
    ['so early that the period before starts before 1970', '1000-01-01'],
  ])('answers nothing for a first day %s', (_, from) => {
    expect(previousPeriod(day(from), day('2026-12-19'))).toBeNull();
  });
});
