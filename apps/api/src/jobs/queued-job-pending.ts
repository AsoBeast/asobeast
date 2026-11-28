import { Queue } from 'bullmq';
import { withTimeout } from '../common/async/with-timeout';

const PENDING_STATES = new Set<string>([
  'waiting',
  'delayed',
  'prioritized',
  'active',
]);

export const QUEUED_JOB_LOOKUP_TIMEOUT_MS = 1_000;

export async function queuedJobPending(
  queue: Queue,
  jobId: string,
): Promise<boolean> {
  const lookup = async () => {
    const job = await queue.getJob(jobId);
    return job !== undefined && PENDING_STATES.has(await job.getState());
  };
  try {
    return await withTimeout(lookup(), QUEUED_JOB_LOOKUP_TIMEOUT_MS);
  } catch {
    return false;
  }
}
