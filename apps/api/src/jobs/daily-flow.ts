import { InjectFlowProducer } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { FlowJobNode, FlowProducer } from 'bullmq';
import { JOB_OPTIONS } from './job-options';
import {
  dailyCompleteJobId,
  DailyCompletePayload,
  FLOW_PRODUCERS,
  JOBS,
  QUEUES,
} from './jobs.types';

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
  ) {}

  async add(
    payload: DailyCompletePayload,
    children: FlowJobNode[],
  ): Promise<void> {
    await this.flowProducer.add(
      {
        name: JOBS.DAILY_COMPLETE,
        queueName: QUEUES.PIPELINE,
        data: payload,
        opts: { ...JOB_OPTIONS, jobId: dailyCompleteJobId(payload.date) },
        children,
      },
      { queuesOptions: QUEUES_OPTIONS },
    );
  }
}
