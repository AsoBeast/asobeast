import { Store } from '@prisma/client';
import {
  AppReadiness,
  AuditCheckResult,
  AuditFactorResult,
  ReadinessEditorial,
  ReadinessItem,
  ReadinessLink,
  ReadinessStatus,
} from '@asobeast/shared';
import {
  AuditCheckId,
  AuditExtract,
  DAY_MS,
  FeaturingReads,
} from './audit-scoring';
import type { EventCalendar } from '../store-connect/app-event-calendar';
import { FEATURING_ROLE_NEEDED } from '../store-connect/asc-featuring-sync.service';
import { PageAppEvent } from '../store-providers/app-store-page';

const EVENTS_LINK: ReadinessLink = {
  href: 'https://developer.apple.com/app-store/in-app-events/',
  label: 'About in-app events',
};

const OFFER_EVENTS_LINK: ReadinessLink = {
  href: 'https://developer.apple.com/help/app-store-connect/offer-in-app-events/offer-in-app-events',
  label: 'Offer an in-app event',
};

const FACTOR_SECTION_LINK: ReadinessLink = {
  href: '#factors-conversion',
  label: 'Where the audit scores it',
};

interface ReuseRow {
  id: ReadinessItem['id'];
  label: string;
  checkId: AuditCheckId;
}

const PREVIEW_VIDEO_ROW: ReuseRow = {
  id: 'preview-video',
  label: 'Preview video',
  checkId: 'preview-video-present',
};

const REUSED_ROWS = [
  { id: 'rating', label: 'Average rating', checkId: 'ratings-average' },
  {
    id: 'update-recency',
    label: 'Update recency',
    checkId: 'conversion-update-recency',
  },
  {
    id: 'localizations',
    label: 'Localizations',
    checkId: 'conversion-localizations',
  },
  { id: 'screenshots', label: 'Screenshots', checkId: 'screenshots-count' },
] as const satisfies readonly ReuseRow[];

const findCheck = (
  factors: AuditFactorResult[],
  checkId: AuditCheckId,
): AuditCheckResult | null => {
  for (const factor of factors) {
    const found = factor.checks.find((item) => item.id === checkId);
    if (found) {
      return found;
    }
  }
  return null;
};

const reusedRow = (
  row: ReuseRow,
  factors: AuditFactorResult[],
): ReadinessItem => {
  const found = findCheck(factors, row.checkId);
  const status: ReadinessStatus =
    found === null || found.status === 'unanswered'
      ? 'unmeasurable'
      : found.status;
  return {
    id: row.id,
    label: row.label,
    status,
    detail: found?.detail ?? null,
    link: FACTOR_SECTION_LINK,
  };
};

const plural = (count: number, noun: string): string =>
  `${count} ${noun}${count === 1 ? '' : 's'}`;

const unmeasurable = (
  id: ReadinessItem['id'],
  label: string,
): ReadinessItem => ({
  id,
  label,
  status: 'unmeasurable',
  detail: null,
  link: null,
});

const notMeasuredWith = (
  id: ReadinessItem['id'],
  label: string,
  detail: string | null,
): ReadinessItem => ({
  id,
  label,
  status: 'unmeasurable',
  detail,
  link: null,
});

export const FEATURING_FRESH_DAYS = 3;

export const STALE_CONSOLE_READ = `The last read from App Store Connect is more than ${FEATURING_FRESH_DAYS} days old. The row answers again after the next sync.`;

const readTooOld = (readAt: Date | null, now: Date): boolean =>
  readAt !== null &&
  now.getTime() - readAt.getTime() >= FEATURING_FRESH_DAYS * DAY_MS;

const staleRead = (id: ReadinessItem['id'], label: string): ReadinessItem =>
  notMeasuredWith(id, label, STALE_CONSOLE_READ);

const listedEvents = (extract: AuditExtract, now: Date): PageAppEvent[] =>
  extract.facts.appEvents.filter(
    (event) =>
      event.endsAt === null ||
      new Date(event.endsAt).getTime() >= now.getTime(),
  );

const eventsRow = (extract: AuditExtract | null, now: Date): ReadinessItem => {
  if (extract === null) {
    return unmeasurable('in-app-events', 'In-app events');
  }
  const count = listedEvents(extract, now).length;
  return {
    id: 'in-app-events',
    label: 'In-app events',
    status: count > 0 ? 'pass' : 'fail',
    detail:
      count > 0
        ? `The store page lists ${plural(count, 'in-app event')}.`
        : 'No in-app event is on the store page.',
    link: EVENTS_LINK,
  };
};

const EVENT_FRESHNESS_DAYS = 30;
const EVENT_FRESHNESS_LABEL = 'Event freshness';

const daysUntil = (date: Date, now: Date): number =>
  Math.ceil((date.getTime() - now.getTime()) / DAY_MS);

const daysAgo = (date: Date, now: Date): number =>
  Math.max(1, Math.floor((now.getTime() - date.getTime()) / DAY_MS));

const freshnessRow = (
  status: ReadinessStatus,
  detail: string,
): ReadinessItem => ({
  id: 'event-freshness',
  label: EVENT_FRESHNESS_LABEL,
  status,
  detail,
  link: OFFER_EVENTS_LINK,
});

const upcomingEventRow = (
  { nextStart, nextEnd }: EventCalendar,
  now: Date,
): ReadinessItem | null => {
  if (nextStart === null || nextEnd === null || nextEnd <= now) {
    return null;
  }
  if (nextStart <= now) {
    return freshnessRow(
      'pass',
      `An approved event runs for ${plural(daysUntil(nextEnd, now), 'more day')}.`,
    );
  }
  const days = daysUntil(nextStart, now);
  return days <= EVENT_FRESHNESS_DAYS
    ? freshnessRow(
        'pass',
        `The next approved event starts in ${plural(days, 'day')}.`,
      )
    : freshnessRow(
        'warn',
        `The next approved event starts in ${days} days, more than ${EVENT_FRESHNESS_DAYS} days from now.`,
      );
};

const draftsNote = (drafts: number): string =>
  drafts === 0
    ? ''
    : ` ${plural(drafts, 'draft or rejected event')} ${drafts === 1 ? 'waits' : 'wait'} in App Store Connect.`;

const endedSinceReadRow = (
  { nextEnd, drafts }: EventCalendar,
  now: Date,
): ReadinessItem | null =>
  nextEnd === null || nextEnd > now
    ? null
    : freshnessRow(
        'warn',
        `An approved event ended ${plural(daysAgo(nextEnd, now), 'day')} ago; the next sync reads whether another one follows.${draftsNote(drafts)}`,
      );

const emptyCalendarRow = (
  calendar: EventCalendar,
  now: Date,
): ReadinessItem => {
  const { lastEnd } = calendar;
  const drafts = draftsNote(calendar.drafts);
  if (calendar.inReview > 0) {
    const inReview =
      calendar.inReview === 1
        ? 'An event is in review'
        : `${calendar.inReview} events are in review`;
    return freshnessRow(
      'warn',
      `${inReview} and no approved event is scheduled.${drafts}`,
    );
  }
  if (lastEnd === null) {
    return freshnessRow(
      'warn',
      `No in-app event has run yet and none is scheduled.${drafts}`,
    );
  }
  const days = daysAgo(lastEnd, now);
  return freshnessRow(
    days > EVENT_FRESHNESS_DAYS ? 'fail' : 'warn',
    `The last event ended ${plural(days, 'day')} ago and no approved event is scheduled.${drafts}`,
  );
};

const eventFreshnessRow = (
  reads: FeaturingReads | null,
  now: Date,
): ReadinessItem => {
  if (reads === null) {
    return unmeasurable('event-freshness', EVENT_FRESHNESS_LABEL);
  }
  if (readTooOld(reads.readAt, now)) {
    return staleRead('event-freshness', EVENT_FRESHNESS_LABEL);
  }
  if (reads.eventsError !== null) {
    return notMeasuredWith(
      'event-freshness',
      EVENT_FRESHNESS_LABEL,
      reads.eventsError,
    );
  }
  if (readTooOld(reads.eventsReadAt, now)) {
    return staleRead('event-freshness', EVENT_FRESHNESS_LABEL);
  }
  if (reads.events === null) {
    return unmeasurable('event-freshness', EVENT_FRESHNESS_LABEL);
  }
  return (
    upcomingEventRow(reads.events, now) ??
    endedSinceReadRow(reads.events, now) ??
    emptyCalendarRow(reads.events, now)
  );
};

const NOMINATIONS_LABEL = 'Nominations';
const PROMO_TEXT_LABEL = 'Promotional text';

const shippedRecently = (factors: AuditFactorResult[]): boolean =>
  findCheck(factors, 'conversion-update-recency')?.status === 'pass';

const leadTimeOf = (reads: FeaturingReads): number | null => {
  if (reads.submittedDate === null || reads.publishStartDate === null) {
    return null;
  }
  const days = Math.ceil(
    (reads.publishStartDate.getTime() - reads.submittedDate.getTime()) / DAY_MS,
  );
  return days >= 1 ? days : null;
};

const windowEnded = (reads: FeaturingReads, now: Date): boolean =>
  reads.publishEndDate !== null &&
  reads.publishEndDate.getTime() <= now.getTime();

const nominationsRow = (
  reads: FeaturingReads | null,
  factors: AuditFactorResult[],
  now: Date,
): ReadinessItem => {
  if (reads === null) {
    return unmeasurable('nominations', NOMINATIONS_LABEL);
  }
  if (readTooOld(reads.readAt, now)) {
    return staleRead('nominations', NOMINATIONS_LABEL);
  }
  if (reads.nominationsError !== null) {
    return notMeasuredWith(
      'nominations',
      NOMINATIONS_LABEL,
      reads.roleRefused ? FEATURING_ROLE_NEEDED : reads.nominationsError,
    );
  }
  const leadTime = leadTimeOf(reads);
  if (reads.submittedNominations > 0 && !windowEnded(reads, now)) {
    return {
      id: 'nominations',
      label: NOMINATIONS_LABEL,
      status: 'pass',
      detail:
        leadTime === null
          ? 'A nomination is submitted for featuring.'
          : `Submitted ${plural(leadTime, 'day')} before the publish window.`,
      link: null,
    };
  }
  if (reads.submittedNominations > 0) {
    return {
      id: 'nominations',
      label: NOMINATIONS_LABEL,
      status: 'warn',
      detail:
        'The publish window of the submitted nomination has ended. Apple asks for nominations at least two weeks ahead.',
      link: null,
    };
  }
  const missed = shippedRecently(factors)
    ? ' The window for the current version was missed until the next release.'
    : '';
  const detail =
    reads.draftNominations > 0
      ? `A nomination is still a draft. Apple asks for nominations at least two weeks ahead.${missed}`
      : `Not nominated. Apple asks for nominations at least two weeks ahead.${missed}`;
  return {
    id: 'nominations',
    label: NOMINATIONS_LABEL,
    status: 'warn',
    detail,
    link: null,
  };
};

const promotionalTextRow = (
  reads: FeaturingReads | null,
  now: Date,
): ReadinessItem => {
  if (reads === null) {
    return unmeasurable('promotional-text', PROMO_TEXT_LABEL);
  }
  if (readTooOld(reads.readAt, now)) {
    return staleRead('promotional-text', PROMO_TEXT_LABEL);
  }
  if (reads.promoError !== null || reads.promoTotal === 0) {
    return notMeasuredWith(
      'promotional-text',
      PROMO_TEXT_LABEL,
      reads.promoError,
    );
  }
  const filled = reads.promoFilled;
  const total = reads.promoTotal;
  return {
    id: 'promotional-text',
    label: PROMO_TEXT_LABEL,
    status: filled === total ? 'pass' : 'warn',
    detail:
      filled === total
        ? `Promotional text is set for all ${total} localizations.`
        : `Promotional text is set for ${filled} of ${total} localizations.`,
    link: null,
  };
};

const editorialOf = (
  extract: AuditExtract | null,
): ReadinessEditorial | null =>
  extract === null
    ? null
    : {
        stories: extract.facts.featuredStories.length,
        editorsChoiceBadge: extract.facts.editorsChoice?.showsBadge === true,
      };

export interface ReadinessInputs {
  store: Store;
  factors: AuditFactorResult[];
  extract: AuditExtract | null;
  featuring: FeaturingReads | null;
  now: Date;
}

export const buildReadiness = ({
  store,
  factors,
  extract,
  featuring,
  now,
}: ReadinessInputs): AppReadiness | null => {
  if (store !== Store.APP_STORE) {
    return null;
  }
  return {
    items: [
      reusedRow(PREVIEW_VIDEO_ROW, factors),
      eventsRow(extract, now),
      eventFreshnessRow(featuring, now),
      nominationsRow(featuring, factors, now),
      promotionalTextRow(featuring, now),
      ...REUSED_ROWS.map((row) => reusedRow(row, factors)),
    ],
    editorial: editorialOf(extract),
    extractAsOf: extract?.asOf ?? null,
  };
};
