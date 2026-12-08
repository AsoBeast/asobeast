import { Queue } from 'bullmq';

const SCHEDULE_TZ = 'UTC';
const PENDING_STATES = new Set(['delayed', 'waiting', 'prioritized']);

export async function ensureCronScheduler(
  queue: Queue,
  id: string,
  pattern: string,
  name: string,
): Promise<void> {
  if (await isCurrent(queue, id, pattern, name)) return;
  await queue.upsertJobScheduler(id, { pattern, tz: SCHEDULE_TZ }, { name });
}

async function isCurrent(
  queue: Queue,
  id: string,
  pattern: string,
  name: string,
): Promise<boolean> {
  const current = await queue.getJobScheduler(id);
  if (
    current?.name !== name ||
    current.pattern !== pattern ||
    current.tz !== SCHEDULE_TZ ||
    current.next === undefined
  ) {
    return false;
  }
  const state = await queue.getJobState(`repeat:${id}:${current.next}`);
  return PENDING_STATES.has(state);
}
