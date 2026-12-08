import type { AscAppEvent, AscEventSchedule } from './asc-listing-api';

export interface EventCalendar {
  nextStart: Date | null;
  nextEnd: Date | null;
  lastEnd: Date | null;
  inReview: number;
  drafts: number;
}

interface EventWindow {
  start: Date;
  end: Date;
}

const APPROVED_STATES: ReadonlySet<string> = new Set(['APPROVED', 'PUBLISHED']);

const RAN_STATES: ReadonlySet<string> = new Set([
  ...APPROVED_STATES,
  'PAST',
  'ARCHIVED',
]);

const REVIEW_STATES: ReadonlySet<string> = new Set([
  'READY_FOR_REVIEW',
  'WAITING_FOR_REVIEW',
  'IN_REVIEW',
  'ACCEPTED',
]);

const DRAFT_STATES: ReadonlySet<string> = new Set(['DRAFT', 'REJECTED']);

const countsIn = (
  schedule: AscEventSchedule,
  territory: string | null,
): boolean => territory === null || schedule.territories.includes(territory);

const dateOf = (value: string | null): Date | null => {
  const parsed = value === null ? NaN : Date.parse(value);
  return Number.isNaN(parsed) ? null : new Date(parsed);
};

const windowOf = (schedule: AscEventSchedule): EventWindow | null => {
  const start = dateOf(schedule.eventStart);
  const end = dateOf(schedule.eventEnd);
  return start === null || end === null ? null : { start, end };
};

const windowsOf = (
  events: AscAppEvent[],
  states: ReadonlySet<string>,
  territory: string | null,
  schedulesOf: (event: AscAppEvent) => AscEventSchedule[],
): EventWindow[] =>
  events
    .filter((event) => states.has(event.state))
    .flatMap(schedulesOf)
    .filter((schedule) => countsIn(schedule, territory))
    .map(windowOf)
    .filter((window): window is EventWindow => window !== null);

const nextWindow = (windows: EventWindow[], readAt: Date): EventWindow | null =>
  windows
    .filter(({ end }) => end > readAt)
    .reduce<EventWindow | null>(
      (earliest, window) =>
        earliest === null || window.start < earliest.start ? window : earliest,
      null,
    );

const lastEnd = (windows: EventWindow[], readAt: Date): Date | null =>
  windows
    .map(({ end }) => end)
    .filter((end) => end <= readAt)
    .reduce<Date | null>(
      (latest, end) => (latest === null || end > latest ? end : latest),
      null,
    );

const countOf = (events: AscAppEvent[], states: ReadonlySet<string>): number =>
  events.filter((event) => states.has(event.state)).length;

export const eventCalendarOf = (
  events: AscAppEvent[],
  territory: string | null,
  readAt: Date,
): EventCalendar => {
  const next = nextWindow(
    windowsOf(events, APPROVED_STATES, territory, (event) => event.schedules),
    readAt,
  );
  const ran = windowsOf(events, RAN_STATES, territory, (event) => [
    ...event.schedules,
    ...event.archivedSchedules,
  ]);
  return {
    nextStart: next?.start ?? null,
    nextEnd: next?.end ?? null,
    lastEnd: lastEnd(ran, readAt),
    inReview: countOf(events, REVIEW_STATES),
    drafts: countOf(events, DRAFT_STATES),
  };
};

export const calendarData = (calendar: EventCalendar, readAt: Date) => ({
  eventsNextStart: calendar.nextStart,
  eventsNextEnd: calendar.nextEnd,
  lastEventEnd: calendar.lastEnd,
  eventsInReview: calendar.inReview,
  eventsDraft: calendar.drafts,
  eventsError: null,
  eventsReadAt: readAt,
});
