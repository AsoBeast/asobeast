import type { ActionContext } from './action-context';
import { windowStart } from './rules/window';

const utcDate = (date: Date): string => date.toISOString().slice(0, 10);

export const searchChangedSince = (
  changes: readonly Date[],
  from: string,
  now: Date,
): boolean => {
  const today = utcDate(now);
  return changes.some(
    (changedAt) => utcDate(changedAt) >= from && utcDate(changedAt) <= today,
  );
};

export function searchChangeWithin(
  context: ActionContext,
  appId: string,
  days: number,
  now: Date,
): boolean {
  const app = context.apps.find(({ id }) => id === appId);
  if (app === undefined) return false;
  return searchChangedSince(
    context.searchRevisionChanges.get(app.store) ?? [],
    windowStart(now, days),
    now,
  );
}
