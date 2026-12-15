import { listedDays } from './listed-days';

describe('listedDays', () => {
  it('leaves out a day whose search listed no apps', () => {
    const days = [
      { date: '2026-07-01', position: null, resultCount: 0 },
      { date: '2026-07-02', position: null, resultCount: null },
      { date: '2026-07-03', position: null },
      { date: '2026-07-04', position: 4, resultCount: 12 },
    ];

    expect(listedDays(days).map((day) => day.date)).toEqual([
      '2026-07-02',
      '2026-07-03',
      '2026-07-04',
    ]);
  });
});
