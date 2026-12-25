import { InjectFlowProducer, InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { FlowJobNode, FlowProducer, Queue } from 'bullmq';
import { addDays, startOfUtcDay } from '../analytics/days';
import { ABANDONED_CLAIM_MS } from './daily-run-ledger';
import { JOB_OPTIONS } from './job-options';
import {
  dailyCompleteJobId,
  DailyCompletePayload,
  dailyHoldJobId,
  FLOW_PRODUCERS,
  JOBS,
  QUEUES,
} from './jobs.types';

export const DAILY_FLOW_BATCH = 500;

const QUEUES_OPTIONS = {
  [QUEUES.PIPELINE]: { defaultJobOptions: JOB_OPTIONS },
  [QUEUES.APP_STORE]: { defaultJobOptions: JOB_OPTIONS },
  [QUEUES.GPLAY]: { defaultJobOptions: JOB_OPTIONS },
};

@Injectable()
export class DailyFlow {
  constructor(
    @InjectFlowProducer(FLOW_PRODUCERS.DAILY_PIPELINE)
    private readonly flowProducer: FlowProducer,
    @InjectQueue(QUEUES.PIPELINE) private readonly pipelineQueue: Queue,
    @InjectQueue(QUEUES.APP_STORE) private readonly appStoreQueue: Queue,
    @InjectQueue(QUEUES.GPLAY) private readonly gplayQueue: Queue,
  ) {}

  async add(
    payload: DailyCompletePayload,
    children: FlowJobNode[],
  ): Promise<void> {
    const queued = [holdNode(payload.date, new Date()), ...children];
    for (let start = 0; start < queued.length; start += DAILY_FLOW_BATCH) {
      await this.flowProducer.add(
        {
          name: JOBS.DAILY_COMPLETE,
          queueName: QUEUES.PIPELINE,
          data: payload,
          opts: { ...JOB_OPTIONS, jobId: dailyCompleteJobId(payload.date) },
          children: queued.slice(start, start + DAILY_FLOW_BATCH),
        },
        { queuesOptions: QUEUES_OPTIONS },
      );
    }
    await this.detachFailed(children);
    await this.pipelineQueue.remove(dailyHoldJobId(payload.date));
  }

  private async detachFailed(children: FlowJobNode[]): Promise<void> {
    for (const queue of [this.appStoreQueue, this.gplayQueue]) {
      const attached = new Set(
        children
          .filter((child) => child.queueName === queue.name)
          .map((child) => child.opts?.jobId),
      );
      const failed = await queue.getRanges(['failed'], 0, -1);
      for (const jobId of failed.filter((id) => attached.has(id))) {
        const job = await queue.getJob(jobId);
        await job?.removeChildDependency();
      }
    }
  }
}

function holdNode(date: string, now: Date): FlowJobNode {
  const expiresAt =
    addDays(startOfUtcDay(new Date(date)), 1).getTime() + ABANDONED_CLAIM_MS;
  return {
    name: JOBS.DAILY_HOLD,
    queueName: QUEUES.PIPELINE,
    opts: {
      jobId: dailyHoldJobId(date),
      delay: Math.max(expiresAt - now.getTime(), 0),
      attempts: 1,
      removeOnComplete: true,
      removeOnFail: true,
      removeDependencyOnFailure: true,
    },
  };
}
