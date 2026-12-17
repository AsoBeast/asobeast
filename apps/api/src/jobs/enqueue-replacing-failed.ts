import { randomUUID } from 'node:crypto';
import { Job, JobsOptions, Queue } from 'bullmq';

type JobTest = (job: Job) => Promise<boolean>;

const hasFailed: JobTest = (job) => job.isFailed();

const hasFinished: JobTest = async (job) =>
  (await job.isFailed()) || (await job.isCompleted());

const enqueueReplacing =
  (isReplaceable: JobTest) =>
  async (
    queue: Queue,
    name: string,
    data: object,
    opts: JobsOptions & { jobId: string },
  ): Promise<boolean> => {
    const existing = await queue.getJob(opts.jobId);
    if (existing) {
      if (!(await isReplaceable(existing))) return false;
      if ((await queue.remove(opts.jobId)) !== 1) return false;
    }
    const enqueueClaim = randomUUID();
    await queue.add(name, { ...data, enqueueClaim }, opts);
    const stored = await queue.getJob(opts.jobId);
    const storedClaim = (stored?.data as { enqueueClaim?: string } | undefined)
      ?.enqueueClaim;
    return storedClaim === enqueueClaim;
  };

export const enqueueReplacingFailed = enqueueReplacing(hasFailed);

export const enqueueReplacingFinished = enqueueReplacing(hasFinished);
