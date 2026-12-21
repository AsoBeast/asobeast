import type { Job, Queue } from 'bullmq';
import { JOB_PRIORITY } from './job-options';

export const MIN_RETURN_MS = 5_000;
export const RETURN_SPACING_MS = 5;

const REQUESTED_PRIORITY = 0;

type Backlog = Pick<Queue, 'getCountsPerPriority' | 'getDelayedCount'>;

export type LeaveSlot = () => void;

const leaveNothing: LeaveSlot = () => undefined;

export class RequestedWorkShare {
  private running = 0;

  constructor(private readonly queue: Backlog) {}

  async enter(
    job: Pick<Job, 'priority'>,
    concurrency: number,
  ): Promise<LeaveSlot | null> {
    if (job.priority !== REQUESTED_PRIORITY) return leaveNothing;
    const share = Math.max(Math.floor(concurrency / 2), 1);
    if (this.running >= share && (await this.scheduledWorkWaits())) return null;
    this.running += 1;
    return () => {
      this.running -= 1;
    };
  }

  async returnInMs(): Promise<number> {
    const [waiting, delayed] = await Promise.all([
      this.waitingAt(REQUESTED_PRIORITY),
      this.queue.getDelayedCount(),
    ]);
    return Math.max((waiting + delayed) * RETURN_SPACING_MS, MIN_RETURN_MS);
  }

  private async scheduledWorkWaits(): Promise<boolean> {
    return (await this.waitingAt(JOB_PRIORITY.scheduled)) > 0;
  }

  private async waitingAt(priority: number): Promise<number> {
    const counts = await this.queue.getCountsPerPriority([priority]);
    return counts[priority];
  }
}
