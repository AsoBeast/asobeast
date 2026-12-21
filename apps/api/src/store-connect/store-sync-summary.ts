import { UnrecoverableError } from 'bullmq';

export interface SyncSummary {
  apps: number;
  instances: number;
  unchanged: number;
  rows: number;
  rateLimited: boolean;
  failed: number;
  skipped: number;
  unresolved: string[];
  fields: number;
  fieldsChanged: number;
  nominations: number;
  promoText: number;
  events: number;
  replies: number;
  repliesCleared: number;
}

export const emptySummary = (): SyncSummary => ({
  apps: 0,
  instances: 0,
  unchanged: 0,
  rows: 0,
  rateLimited: false,
  failed: 0,
  skipped: 0,
  unresolved: [],
  fields: 0,
  fieldsChanged: 0,
  nominations: 0,
  promoText: 0,
  events: 0,
  replies: 0,
  repliesCleared: 0,
});

export const retriesFailures = (
  summary: SyncSummary,
  finalAttempt: boolean,
): boolean => !finalAttempt && !summary.rateLimited && summary.failed > 0;

export class PartialSyncRetryError extends Error {
  constructor(failed: number) {
    super(
      `the sync tries again after ${failed} failure${failed === 1 ? '' : 's'}`,
    );
    this.name = 'PartialSyncRetryError';
  }
}

export class StoreConnectionRejectedError extends UnrecoverableError {}
