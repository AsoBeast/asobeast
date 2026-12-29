import type { ChangeField } from '@asobeast/shared';
import { storefrontReads } from '../../keywords/localization-markets';
import type { ActionChangeEvent, ActionContextApp } from '../action-context';

export const REGRESSION_INDEXED_FIELDS: readonly ChangeField[] = [
  'title',
  'subtitle',
  'summary',
  'description',
];
export const KEYWORD_FIELD_RELEASE_DAYS = 30;

const RELEASE_SPAN_MS = KEYWORD_FIELD_RELEASE_DAYS * 86_400_000;

function carriedKeywordField(
  app: ActionContextApp,
  country: string,
  release: ActionChangeEvent,
): boolean {
  if (app.store !== 'APP_STORE') return false;
  const reads = new Set<string>(
    storefrontReads(app, country).map((read) => read.localization),
  );
  const releasedAt = release.capturedAt.getTime();
  return app.keywordFieldSaves.some(
    (save) =>
      reads.has(save.localization) &&
      save.savedAt.getTime() <= releasedAt &&
      releasedAt - save.savedAt.getTime() <= RELEASE_SPAN_MS,
  );
}

export function indexedChangesOf(
  app: ActionContextApp,
  country: string,
): ActionChangeEvent[] {
  return app.changeEvents.filter(
    (event) =>
      event.country === country &&
      (REGRESSION_INDEXED_FIELDS.includes(event.field) ||
        (event.field === 'version' &&
          carriedKeywordField(app, country, event))),
  );
}

export interface ChangeDay {
  date: string;
  fields: ChangeField[];
}

export function indexedChangeDays(
  events: ActionChangeEvent[],
  start: string,
): ChangeDay[] {
  const byDay = new Map<string, Set<ChangeField>>();
  for (const event of events) {
    const date = event.capturedAt.toISOString().slice(0, 10);
    if (date < start) continue;
    const fields = byDay.get(date) ?? new Set<ChangeField>();
    fields.add(event.field);
    byDay.set(date, fields);
  }
  return [...byDay.entries()]
    .map(([date, fields]) => ({ date, fields: [...fields].sort() }))
    .sort((left, right) => right.date.localeCompare(left.date));
}

export const latestChangeBy = (
  changeDays: readonly ChangeDay[],
  onset: string,
): string | undefined => changeDays.find((day) => day.date <= onset)?.date;
