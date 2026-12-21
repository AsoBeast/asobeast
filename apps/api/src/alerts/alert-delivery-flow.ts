import { AlertBatchPayload } from '@asobeast/shared';
import { DefaultJobOptions, FlowJob } from 'bullmq';
import { JOB_OPTIONS } from '../jobs/job-options';
import { JOBS, QUEUES } from '../jobs/jobs.types';
import { filterBatch } from './alert-batch-filter';
import { subscriptionThreshold } from './rank-threshold';

const ALERT_DELIVERY_DEDUPE_SECONDS = 7 * 24 * 60 * 60;

export const ALERT_BACKOFF: { readonly type: 'custom' } = { type: 'custom' };

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

export const ALERT_RETRY_DELAYS_MS: readonly number[] = [
  MINUTE_MS,
  5 * MINUTE_MS,
  15 * MINUTE_MS,
  30 * MINUTE_MS,
  HOUR_MS,
  2 * HOUR_MS,
  3 * HOUR_MS,
  4 * HOUR_MS,
];

export const ALERT_DELIVERY_JOB_OPTIONS = {
  ...JOB_OPTIONS,
  attempts: ALERT_RETRY_DELAYS_MS.length + 1,
  backoff: ALERT_BACKOFF,
  removeOnComplete: { age: ALERT_DELIVERY_DEDUPE_SECONDS },
} satisfies DefaultJobOptions;

export interface DeliveryFlow {
  channel: string;
  flow: FlowJob;
}

interface CreateDeliveryFlowsInput {
  batches: { owned: AlertBatchPayload; competitors: AlertBatchPayload };
  workspaceId: string;
  flushId: string;
  kind: 'webhook' | 'email';
  subscription: {
    id: string;
    events: string[];
    reviewScores: number[];
    confirmDrops?: boolean;
    ratingDropTenths?: number | null;
    rankDropThreshold?: number | null;
  };
  instanceThreshold: number;
  jobName: typeof JOBS.DELIVER_ALERT | typeof JOBS.DELIVER_EMAIL;
}

export function createDeliveryFlows(
  input: CreateDeliveryFlowsInput,
): DeliveryFlow[] {
  const allowed = new Set(input.subscription.events);
  const options = {
    reviewScores: input.subscription.reviewScores,
    confirmDrops: input.subscription.confirmDrops === true,
    ratingDropTenths: input.subscription.ratingDropTenths,
    rankThreshold: subscriptionThreshold(
      input.subscription,
      input.instanceThreshold,
    ),
  };
  const owned = filterBatch(input.batches.owned, allowed, options);
  const competitors = filterBatch(input.batches.competitors, allowed, options);
  if (!owned && !competitors) return [];
  const node = (payload: AlertBatchPayload, child: boolean): FlowJob => ({
    name: input.jobName,
    queueName: QUEUES.ALERTS,
    data:
      input.kind === 'webhook'
        ? {
            webhookId: input.subscription.id,
            payload,
            workspaceId: input.workspaceId,
          }
        : {
            emailAlertId: input.subscription.id,
            payload,
            workspaceId: input.workspaceId,
          },
    opts: {
      ...ALERT_DELIVERY_JOB_OPTIONS,
      jobId: `flush~${input.flushId}~${input.kind}~${input.subscription.id}~${payload.scope}`,
      ...(child ? { removeDependencyOnFailure: true } : {}),
    },
  });
  const channel = `${input.kind}:${input.subscription.id}`;
  if (owned && competitors) {
    return [
      {
        channel,
        flow: {
          ...node(competitors, false),
          children: [node(owned, true)],
        },
      },
    ];
  }
  if (owned) return [{ channel, flow: node(owned, false) }];
  if (competitors) return [{ channel, flow: node(competitors, false) }];
  return [];
}
