import { Store } from '@prisma/client';
import { DefaultJobOptions, JobsOptions } from 'bullmq';

export const JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5000 },
  removeOnComplete: 1000,
  removeOnFail: 5000,
} satisfies DefaultJobOptions;

export const PAGE_RETRY_OPTIONS = {
  ...JOB_OPTIONS,
  attempts: 6,
  delay: 15_000,
  backoff: { type: 'exponential', delay: 15_000, jitter: 0.5 },
} satisfies JobsOptions;

export const BILLING_EVENT_JOB_OPTIONS = {
  ...JOB_OPTIONS,
  attempts: 12,
} satisfies DefaultJobOptions;

export const REVIEW_SYNC_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 2 * 60_000 },
} satisfies DefaultJobOptions;

export const READ_SCREENSHOTS_JOB_OPTIONS = {
  attempts: 4,
  backoff: { type: 'exponential', delay: 30_000 },
} satisfies DefaultJobOptions;

export const STORE_REPORT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 60_000 },
} satisfies DefaultJobOptions;

export const JOB_PRIORITY = {
  scheduled: 1,
  firstScore: 2,
  deferred: 3,
} as const;

export const SCHEDULED_JOB_OPTIONS = {
  priority: JOB_PRIORITY.scheduled,
} satisfies DefaultJobOptions;

export const FIRST_SCORE_JOB_OPTIONS = {
  priority: JOB_PRIORITY.firstScore,
} satisfies DefaultJobOptions;

export const DEFERRED_JOB_OPTIONS = {
  priority: JOB_PRIORITY.deferred,
} satisfies DefaultJobOptions;

export function reviewSyncJobOptions(store: Store): DefaultJobOptions {
  return store === Store.APP_STORE ? REVIEW_SYNC_JOB_OPTIONS : {};
}
