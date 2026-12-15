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
