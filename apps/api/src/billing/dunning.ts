import type { Prisma } from '@prisma/client';
import type { SubscriptionStatus } from './subscription-status';

const DAY_MS = 24 * 60 * 60 * 1000;

export const DECLINE_REMINDER_DAYS = [3, 7] as const;

export type DeclineReminderDay = (typeof DECLINE_REMINDER_DAYS)[number];

export type DeclineNotice = 'first' | DeclineReminderDay;

export const DECLINE_NOTICES_END_DAYS = 14;

const UNPAID_STATUSES: SubscriptionStatus[] = ['past_due', 'unpaid'];

export const FIRST_CHARGE_OWED = {
  subscriptionStatus: { in: UNPAID_STATUSES },
  firstPaidAt: null,
} satisfies Prisma.WorkspaceWhereInput;

export const NO_DUNNING = {
  dunningNotifiedAt: null,
  declineReminderDay: null,
} as const;

export interface DunningState {
  dunningNotifiedAt: Date | null;
}

export function leftUnpaid(status: string | null): boolean {
  return UNPAID_STATUSES.some((unpaid) => unpaid === status);
}

export function entersDunning(
  state: DunningState,
  status: SubscriptionStatus,
): boolean {
  return status === 'past_due' && state.dunningNotifiedAt === null;
}

export function leavesDunning(
  state: DunningState,
  status: SubscriptionStatus,
): boolean {
  if (state.dunningNotifiedAt === null) return false;
  return status === 'active' || status === 'trialing';
}

export interface DeclineProgress extends DunningState {
  trialEndsAt: Date | null;
  declineReminderDay: number | null;
}

export function declineNoticesEnded(since: Date, now: Date): boolean {
  return now.getTime() - since.getTime() >= DECLINE_NOTICES_END_DAYS * DAY_MS;
}

export function dueDeclineNotice(
  { trialEndsAt, dunningNotifiedAt, declineReminderDay }: DeclineProgress,
  now: Date,
): DeclineNotice | null {
  const since = dunningNotifiedAt ?? trialEndsAt;
  if (since === null || since > now || declineNoticesEnded(since, now)) {
    return null;
  }
  if (dunningNotifiedAt === null) return 'first';

  const elapsed = now.getTime() - dunningNotifiedAt.getTime();
  const sent = declineReminderDay ?? 0;
  const due = DECLINE_REMINDER_DAYS.filter(
    (day) => day > sent && elapsed >= day * DAY_MS,
  );
  return due.at(-1) ?? null;
}
