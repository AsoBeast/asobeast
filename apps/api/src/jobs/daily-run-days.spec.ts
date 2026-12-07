import { dailyRunDays, type DailyRunRow } from './daily-run-days';

const day = (date: string): Date => new Date(`${date}T00:00:00.000Z`);

const ranOn = (date: string): DailyRunRow => ({
  date: day(date),
  startedAt: new Date(`${date}T03:00:00.000Z`),
  fannedOutAt: new Date(`${date}T03:01:00.000Z`),
  completedAt: new Date(`${date}T04:00:00.000Z`),
});

const rangeOf = (
  from: string,
  to: string,
  firstRun: string | null = '2026-11-01',
) => ({
  from: day(from),
  to: day(to),
  today: day('2026-12-06'),
  firstRun: firstRun ? day(firstRun) : null,
});

const states = (days: ReturnType<typeof dailyRunDays>) =>
  days.map(({ date, state }) => [date, state]);

describe('dailyRunDays', () => {
  it('marks every past day without a row as missed', () => {
    const rows = ['2026-12-01', '2026-12-02', '2026-12-04'].map(ranOn);

    expect(
      states(dailyRunDays(rows, rangeOf('2026-12-01', '2026-12-05'))),
    ).toEqual([
      ['2026-12-01', 'ran'],
      ['2026-12-02', 'ran'],
      ['2026-12-03', 'missed'],
      ['2026-12-04', 'ran'],
      ['2026-12-05', 'missed'],
    ]);
  });

  it('starts at the first recorded run', () => {
    const rows = [ranOn('2026-12-03')];

    expect(
      states(
        dailyRunDays(rows, rangeOf('2026-12-01', '2026-12-05', '2026-12-03')),
      ),
    ).toEqual([
      ['2026-12-03', 'ran'],
      ['2026-12-04', 'missed'],
      ['2026-12-05', 'missed'],
    ]);
  });

  it('lists nothing before any run was recorded', () => {
    expect(dailyRunDays([], rangeOf('2026-12-01', '2026-12-05', null))).toEqual(
      [],
    );
  });

  it('leaves out today while it has no row', () => {
    const rows = [ranOn('2026-12-04')];

    expect(
      states(dailyRunDays(rows, rangeOf('2026-12-04', '2026-12-06'))),
    ).toEqual([
      ['2026-12-04', 'ran'],
      ['2026-12-05', 'missed'],
    ]);
  });

  it('lists today once its run fanned out', () => {
    const rows = [ranOn('2026-12-06')];

    expect(
      states(dailyRunDays(rows, rangeOf('2026-12-06', '2026-12-06'))),
    ).toEqual([['2026-12-06', 'ran']]);
  });

  it('stops at today', () => {
    const rows = [ranOn('2026-12-05')];

    expect(
      states(dailyRunDays(rows, rangeOf('2026-12-05', '2026-12-09'))).map(
        ([date]) => date,
      ),
    ).toEqual(['2026-12-05']);
  });

  it('keeps the times of a run that has not finished', () => {
    const rows = [{ ...ranOn('2026-12-04'), completedAt: null }];

    expect(dailyRunDays(rows, rangeOf('2026-12-04', '2026-12-04'))).toEqual([
      {
        date: '2026-12-04',
        state: 'ran',
        startedAt: '2026-12-04T03:00:00.000Z',
        completedAt: null,
      },
    ]);
  });

  it('calls a past claim that never fanned out missed and keeps its start', () => {
    const rows = [
      { ...ranOn('2026-12-04'), fannedOutAt: null, completedAt: null },
    ];

    expect(dailyRunDays(rows, rangeOf('2026-12-04', '2026-12-04'))).toEqual([
      {
        date: '2026-12-04',
        state: 'missed',
        startedAt: '2026-12-04T03:00:00.000Z',
        completedAt: null,
      },
    ]);
  });

  it('leaves out today while its claim has not fanned out', () => {
    const rows = [
      { ...ranOn('2026-12-06'), fannedOutAt: null, completedAt: null },
    ];

    expect(dailyRunDays(rows, rangeOf('2026-12-06', '2026-12-06'))).toEqual([]);
  });

  it('starts a missed day without a row with no times', () => {
    expect(
      dailyRunDays([], rangeOf('2026-12-05', '2026-12-05', '2026-12-01')),
    ).toEqual([
      {
        date: '2026-12-05',
        state: 'missed',
        startedAt: null,
        completedAt: null,
      },
    ]);
  });
});
