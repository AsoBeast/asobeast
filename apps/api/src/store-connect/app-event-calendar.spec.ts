import { eventCalendarOf } from './app-event-calendar';
import type { AscAppEvent, AscEventSchedule } from './asc-listing-api';

const READ_AT = new Date('2026-12-08T12:00:00.000Z');

const scheduleOf = (
  start: string | null,
  end: string | null,
  territories: string[] = ['USA'],
): AscEventSchedule => ({ territories, eventStart: start, eventEnd: end });

let nextId = 0;

const eventOf = (
  state: string,
  schedules: AscEventSchedule[],
  archived: AscEventSchedule[] = [],
): AscAppEvent => ({
  id: `event-${(nextId += 1)}`,
  state,
  schedules,
  archivedSchedules: archived,
});

const day = (date: string): Date => new Date(`${date}T00:00:00.000Z`);

const iso = (date: string): string => day(date).toISOString();

describe('eventCalendarOf', () => {
  it('answers an empty calendar without events', () => {
    expect(eventCalendarOf([], 'USA', READ_AT)).toEqual({
      nextStart: null,
      nextEnd: null,
      lastEnd: null,
      inReview: 0,
      drafts: 0,
    });
  });

  it('takes the running approved event as the next one', () => {
    const calendar = eventCalendarOf(
      [
        eventOf('PUBLISHED', [
          scheduleOf(iso('2026-12-01'), iso('2026-12-20')),
        ]),
      ],
      'USA',
      READ_AT,
    );

    expect(calendar).toMatchObject({
      nextStart: day('2026-12-01'),
      nextEnd: day('2026-12-20'),
      lastEnd: null,
    });
  });

  it('takes the earliest upcoming approved event', () => {
    const calendar = eventCalendarOf(
      [
        eventOf('APPROVED', [scheduleOf(iso('2027-01-10'), iso('2027-01-20'))]),
        eventOf('APPROVED', [scheduleOf(iso('2026-12-15'), iso('2026-12-25'))]),
      ],
      'USA',
      READ_AT,
    );

    expect(calendar).toMatchObject({
      nextStart: day('2026-12-15'),
      nextEnd: day('2026-12-25'),
    });
  });

  it("keeps the next event's own window across a gap", () => {
    const calendar = eventCalendarOf(
      [
        eventOf('PUBLISHED', [
          scheduleOf(iso('2026-12-01'), iso('2026-12-10')),
        ]),
        eventOf('APPROVED', [scheduleOf(iso('2027-01-17'), iso('2027-01-31'))]),
      ],
      'USA',
      READ_AT,
    );

    expect(calendar).toMatchObject({
      nextStart: day('2026-12-01'),
      nextEnd: day('2026-12-10'),
    });
  });

  it('reads a published event past its end as ended', () => {
    const calendar = eventCalendarOf(
      [
        eventOf('PUBLISHED', [
          scheduleOf(iso('2026-11-01'), iso('2026-11-20')),
        ]),
      ],
      'USA',
      READ_AT,
    );

    expect(calendar).toMatchObject({
      nextStart: null,
      nextEnd: null,
      lastEnd: day('2026-11-20'),
    });
  });

  it('reads the last end from an archived schedule', () => {
    const calendar = eventCalendarOf(
      [
        eventOf(
          'ARCHIVED',
          [],
          [scheduleOf(iso('2026-10-01'), iso('2026-10-31'))],
        ),
      ],
      'USA',
      READ_AT,
    );

    expect(calendar.lastEnd).toEqual(day('2026-10-31'));
  });

  it('takes the latest end of every ended event', () => {
    const calendar = eventCalendarOf(
      [
        eventOf('PAST', [scheduleOf(iso('2026-10-01'), iso('2026-10-31'))]),
        eventOf('PUBLISHED', [
          scheduleOf(iso('2026-11-01'), iso('2026-11-20')),
        ]),
      ],
      'USA',
      READ_AT,
    );

    expect(calendar.lastEnd).toEqual(day('2026-11-20'));
  });

  it('ignores an event scheduled only outside the home storefront', () => {
    const calendar = eventCalendarOf(
      [
        eventOf('PUBLISHED', [
          scheduleOf(iso('2026-12-01'), iso('2026-12-20'), ['JPN']),
        ]),
      ],
      'USA',
      READ_AT,
    );

    expect(calendar.nextStart).toBeNull();
  });

  it('counts every storefront when the territory is unknown', () => {
    const calendar = eventCalendarOf(
      [
        eventOf('PUBLISHED', [
          scheduleOf(iso('2026-12-01'), iso('2026-12-20'), ['JPN']),
        ]),
      ],
      null,
      READ_AT,
    );

    expect(calendar).toMatchObject({
      nextStart: day('2026-12-01'),
      nextEnd: day('2026-12-20'),
    });
  });

  it('matches nothing with an empty territory list', () => {
    const calendar = eventCalendarOf(
      [
        eventOf('PUBLISHED', [
          scheduleOf(iso('2026-12-01'), iso('2026-12-20'), []),
        ]),
      ],
      'USA',
      READ_AT,
    );

    expect(calendar.nextStart).toBeNull();
  });

  it('skips a schedule without dates', () => {
    const calendar = eventCalendarOf(
      [
        eventOf('APPROVED', [scheduleOf(null, iso('2026-12-20'))]),
        eventOf('APPROVED', [scheduleOf(iso('2026-12-10'), 'not a date')]),
      ],
      'USA',
      READ_AT,
    );

    expect(calendar).toMatchObject({ nextStart: null, nextEnd: null });
  });

  it('never reads a draft or an event in review as next or ended', () => {
    const calendar = eventCalendarOf(
      [
        eventOf('DRAFT', [
          scheduleOf(iso('2026-10-01'), iso('2026-10-31')),
          scheduleOf(iso('2026-12-15'), iso('2026-12-25')),
        ]),
        eventOf('IN_REVIEW', [
          scheduleOf(iso('2026-09-01'), iso('2026-09-30')),
          scheduleOf(iso('2026-12-20'), iso('2026-12-30')),
        ]),
      ],
      'USA',
      READ_AT,
    );

    expect(calendar).toMatchObject({
      nextStart: null,
      nextEnd: null,
      lastEnd: null,
    });
  });

  it('counts events in review and drafts', () => {
    const calendar = eventCalendarOf(
      [
        'READY_FOR_REVIEW',
        'WAITING_FOR_REVIEW',
        'IN_REVIEW',
        'ACCEPTED',
        'DRAFT',
        'REJECTED',
        'PUBLISHED',
      ].map((state) => eventOf(state, [])),
      'USA',
      READ_AT,
    );

    expect(calendar).toMatchObject({ inReview: 4, drafts: 2 });
  });

  it('counts drafts outside the home storefront', () => {
    const calendar = eventCalendarOf(
      [
        eventOf('DRAFT', [
          scheduleOf(iso('2026-12-15'), iso('2026-12-25'), ['JPN']),
        ]),
      ],
      'USA',
      READ_AT,
    );

    expect(calendar.drafts).toBe(1);
  });

  it('ends exactly at the read time', () => {
    const calendar = eventCalendarOf(
      [
        eventOf('PUBLISHED', [
          scheduleOf(iso('2026-12-01'), READ_AT.toISOString()),
        ]),
      ],
      'USA',
      READ_AT,
    );

    expect(calendar).toMatchObject({
      nextStart: null,
      nextEnd: null,
      lastEnd: READ_AT,
    });
  });
});
