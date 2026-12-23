import type { Job } from 'bullmq';

export const firstDueAt = ({
  timestamp,
  opts,
}: Pick<Job, 'timestamp' | 'opts'>): Date =>
  new Date(timestamp + (opts.delay ?? 0));
