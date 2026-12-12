import {
  completionHours,
  dueDailyRunDate,
  firstDueSlot,
  nextDailyRun,
  nextRun,
  nextWeeklyRun,
  previousDailyRun,
} from './daily-schedule';

describe('nextDailyRun', () => {
  it('reads the next run from a daily cron', () => {
    expect(nextDailyRun('0 3 * * *', new Date('2026-08-08T01:00:00Z'))).toEqual(
      new Date('2026-08-08T03:00:00Z'),
    );
  });

  it('rolls to tomorrow once today has passed', () => {
    expect(nextDailyRun('0 3 * * *', new Date('2026-08-08T04:00:00Z'))).toEqual(
      new Date('2026-08-09T03:00:00Z'),
    );
  });

  it('rolls forward on the exact minute rather than reporting the past', () => {
    expect(nextDailyRun('0 3 * * *', new Date('2026-08-08T03:00:00Z'))).toEqual(
      new Date('2026-08-09T03:00:00Z'),
    );
  });

  it('stays in utc across a month boundary', () => {
    expect(
      nextDailyRun('30 23 * * *', new Date('2026-08-31T23:45:00Z')),
    ).toEqual(new Date('2026-09-01T23:30:00Z'));
  });

  it('skips the days a weekday schedule leaves out', () => {
    expect(
      nextDailyRun('0 9 * * 1-5', new Date('2026-12-11T10:00:00Z')),
    ).toEqual(new Date('2026-12-14T09:00:00Z'));
  });

  it('starts the next run at the first time of the next day for several times a day', () => {
    expect(
      nextDailyRun('0 */6 * * *', new Date('2026-12-11T07:00:00Z')),
    ).toEqual(new Date('2026-12-12T00:00:00Z'));
  });

  it('reports nothing for an out of range time', () => {
    expect(nextDailyRun('0 25 * * *', new Date())).toBeNull();
  });
});

describe('previousDailyRun', () => {
  it('answers the slot of today once it has passed', () => {
    expect(
      previousDailyRun('0 3 * * *', new Date('2026-08-08T03:00:00Z')),
    ).toEqual(new Date('2026-08-08T03:00:00Z'));
  });

  it("answers yesterday's slot before today's has come", () => {
    expect(
      previousDailyRun('0 3 * * *', new Date('2026-08-08T02:59:00Z')),
    ).toEqual(new Date('2026-08-07T03:00:00Z'));
  });

  it('reaches back over the days a weekday schedule leaves out', () => {
    expect(
      previousDailyRun('0 9 * * 1-5', new Date('2026-12-14T08:00:00Z')),
    ).toEqual(new Date('2026-12-11T09:00:00Z'));
  });

  it('answers the first time of the day for several times a day', () => {
    expect(
      previousDailyRun('0 */6 * * *', new Date('2026-12-11T19:00:00Z')),
    ).toEqual(new Date('2026-12-11T00:00:00Z'));
  });

  it('reports nothing for a pattern that is not cron', () => {
    expect(previousDailyRun('not a cron', new Date())).toBeNull();
  });
});

describe('nextWeeklyRun', () => {
  it('reads the coming weekday from a weekly cron', () => {
    expect(
      nextWeeklyRun('0 4 * * 0', new Date('2026-08-10T09:00:00Z')),
    ).toEqual(new Date('2026-08-16T04:00:00Z'));
  });

  it('stays on the same day when the hour is still ahead', () => {
    expect(
      nextWeeklyRun('0 4 * * 0', new Date('2026-08-16T03:00:00Z')),
    ).toEqual(new Date('2026-08-16T04:00:00Z'));
  });

  it('rolls a week forward once the hour has passed', () => {
    expect(
      nextWeeklyRun('0 4 * * 0', new Date('2026-08-16T05:00:00Z')),
    ).toEqual(new Date('2026-08-23T04:00:00Z'));
  });

  it('rolls forward on the exact minute rather than reporting the past', () => {
    expect(
      nextWeeklyRun('0 4 * * 0', new Date('2026-08-16T04:00:00Z')),
    ).toEqual(new Date('2026-08-23T04:00:00Z'));
  });

  it('treats sunday as seven exactly as cron does', () => {
    const now = new Date('2026-08-10T09:00:00Z');
    expect(nextWeeklyRun('0 4 * * 7', now)).toEqual(
      nextWeeklyRun('0 4 * * 0', now),
    );
  });

  it('stays in utc across a month boundary', () => {
    expect(
      nextWeeklyRun('30 23 * * 0', new Date('2026-08-30T23:45:00Z')),
    ).toEqual(new Date('2026-09-06T23:30:00Z'));
  });

  it('reports nothing for a schedule that is not once a week', () => {
    const now = new Date('2026-08-10T09:00:00Z');
    expect(nextWeeklyRun('0 3 * * *', now)).toBeNull();
    expect(nextWeeklyRun('*/15 * * * 0', now)).toBeNull();
    expect(nextWeeklyRun('0 4 * * 1-5', now)).toBeNull();
    expect(nextWeeklyRun('', now)).toBeNull();
  });

  it('reports nothing for an out of range time', () => {
    const now = new Date('2026-08-10T09:00:00Z');
    expect(nextWeeklyRun('0 24 * * 0', now)).toBeNull();
    expect(nextWeeklyRun('60 4 * * 0', now)).toBeNull();
  });
});

describe('completionHours', () => {
  it('divides the day of work by the hourly capacity', () => {
    expect(completionHours(1_200, 2_400)).toBe(12);
  });

  it('says nothing when there is no capacity to divide by', () => {
    expect(completionHours(1_200, 0)).toBeNull();
  });

  it('completes instantly with nothing to do', () => {
    expect(completionHours(0, 2_400)).toBe(0);
  });

  it('completes instantly when a store has neither work nor capacity', () => {
    expect(completionHours(0, 0)).toBe(0);
  });
});

describe('nextRun', () => {
  const now = new Date('2026-11-11T12:00:00Z');

  it('reads a weekday name exactly as its number', () => {
    expect(nextRun('30 7 * * MON', now)).toEqual(
      new Date('2026-11-16T07:30:00Z'),
    );
    expect(nextRun('30 7 * * mon', now)).toEqual(nextRun('30 7 * * 1', now));
  });

  it('answers the nearest of several days', () => {
    expect(nextRun('30 7 * * MON,THU', now)).toEqual(
      new Date('2026-11-12T07:30:00Z'),
    );
    expect(nextRun('0 4 * * 1-5', now)).toEqual(
      new Date('2026-11-12T04:00:00Z'),
    );
  });

  it('answers later today while the time is still ahead', () => {
    expect(nextRun('0 18 * * *', now)).toEqual(
      new Date('2026-11-11T18:00:00Z'),
    );
  });

  it('rolls forward on the exact minute rather than reporting the past', () => {
    expect(nextRun('0 12 * * WED', now)).toEqual(
      new Date('2026-11-18T12:00:00Z'),
    );
  });

  it('stays in utc across a month boundary', () => {
    expect(nextRun('30 23 * * SUN', new Date('2026-08-30T23:45:00Z'))).toEqual(
      new Date('2026-09-06T23:30:00Z'),
    );
  });

  it('reports nothing for a pattern that is not cron', () => {
    expect(nextRun('', now)).toBeNull();
    expect(nextRun('  ', now)).toBeNull();
    expect(nextRun('not a cron', now)).toBeNull();
    expect(nextRun('60 4 * * 0', now)).toBeNull();
  });
});

describe('firstDueSlot', () => {
  const slot = (cron: string, at: string) =>
    firstDueSlot(cron, new Date(at))?.toISOString() ?? null;

  it('answers the first slot of the day once it has passed', () => {
    expect(slot('0 3,15 * * *', '2026-12-07T16:00:00Z')).toBe(
      '2026-12-07T03:00:00.000Z',
    );
    expect(slot('0 3 * * *', '2026-12-07T03:00:00Z')).toBe(
      '2026-12-07T03:00:00.000Z',
    );
  });

  it('answers nothing before the slot or for no schedule', () => {
    expect(slot('0 3 * * *', '2026-12-07T02:59:59Z')).toBeNull();
    expect(slot('', '2026-12-07T05:00:00Z')).toBeNull();
  });

  it('counts a slot at midnight as the day it starts', () => {
    expect(slot('0 0 * * *', '2026-12-07T00:00:00Z')).toBe(
      '2026-12-07T00:00:00.000Z',
    );
  });
});

describe('dueDailyRunDate', () => {
  const due = (cron: string, at: string) => dueDailyRunDate(cron, new Date(at));

  it('is not due before the day has reached its slot', () => {
    expect(due('0 3 * * *', '2026-12-07T01:00:00Z')).toBeNull();
  });

  it('is due from the slot until the end of the utc day', () => {
    expect(due('0 3 * * *', '2026-12-07T03:00:00Z')).toBe('2026-12-07');
    expect(due('0 3 * * *', '2026-12-07T23:59:59Z')).toBe('2026-12-07');
  });

  it('is due once per day for a schedule with several times', () => {
    expect(due('0 3,15 * * *', '2026-12-07T16:00:00Z')).toBe('2026-12-07');
  });

  it('is not due on a day the schedule skips', () => {
    expect(due('0 3 * * 1', '2026-12-08T05:00:00Z')).toBeNull();
    expect(due('0 3 * * 1', '2026-12-07T05:00:00Z')).toBe('2026-12-07');
  });

  it('is due at exactly midnight for a midnight schedule', () => {
    expect(due('0 0 * * *', '2026-12-07T00:00:00.000Z')).toBe('2026-12-07');
  });

  it('is never due for a paused schedule', () => {
    expect(due('0 0 29 2 *', '2026-12-07T05:00:00Z')).toBeNull();
  });
});
