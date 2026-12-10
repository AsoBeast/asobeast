import type { ActionContext } from './action-context';
import { windowStart } from './rules/window';

const utcDate = (date: Date): string => date.toISOString().slice(0, 10);

export function searchChangeWithin(
  context: ActionContext,
  appId: string,
  days: number,
  now: Date,
): boolean {
  const app = context.apps.find(({ id }) => id === appId);
  if (app === undefined) return false;
  const start = windowStart(now, days);
  const today = utcDate(now);
  return (context.searchRevisionChanges.get(app.store) ?? []).some(
    (changedAt) => utcDate(changedAt) >= start && utcDate(changedAt) <= today,
  );
}
