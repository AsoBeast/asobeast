import { dateBefore, daysBetween } from './window';

describe('dateBefore', () => {
  it('counts whole UTC days back', () => {
    expect(dateBefore('2026-07-20', 7)).toBe('2026-07-13');
  });

  it('crosses a month', () => {
    expect(dateBefore('2026-03-02', 5)).toBe('2026-02-25');
  });
});

describe('daysBetween', () => {
  it('counts calendar days between two dates', () => {
    expect(daysBetween('2026-07-18', '2026-07-28')).toBe(10);
  });
});
