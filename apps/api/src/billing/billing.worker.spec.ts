import { ConfigService } from '@nestjs/config';
import { Job, Queue } from 'bullmq';
import { Env } from '../config/env';
import { JOBS, type BillingEventPayload } from '../jobs/jobs.types';
import { SCHEDULE_RECHECK_MS } from '../jobs/schedule-registration';
import { RedisOutageLog } from '../redis/redis-outage-log';
import { BillingReconciler } from './billing-reconciler.service';
import { BillingWebhookService } from './billing-webhook.service';
import { BillingWorker } from './billing.worker';
import { DowngradeWarner } from './downgrade-warner.service';
import { PaymentReminders } from './payment-reminders.service';
import { PriceCatalog } from './price-catalog';
import { TrialNotifier } from './trial-notifier.service';

describe('BillingWorker schedules', () => {
  const build = () => {
    const queue = {
      closing: undefined,
      getJobScheduler: jest.fn().mockResolvedValue(undefined),
      upsertJobScheduler: jest.fn().mockResolvedValue(undefined),
    };
    const config = { get: jest.fn((key: string) => `pattern:${key}`) };
    const worker = new BillingWorker(
      queue as unknown as Queue,
      {} as BillingWebhookService,
      {} as BillingReconciler,
      {} as TrialNotifier,
      {} as PaymentReminders,
      {} as DowngradeWarner,
      {} as PriceCatalog,
      config as unknown as ConfigService<Env, true>,
      new RedisOutageLog(),
    );
    return { worker, queue };
  };

  afterEach(() => jest.useRealTimers());

  it('registers both schedulers in utc', async () => {
    const { worker, queue } = build();

    await worker.registerSchedules();

    expect(queue.upsertJobScheduler.mock.calls).toEqual([
      [
        'billing-reconcile',
        { pattern: 'pattern:CRON_BILLING_RECONCILE', tz: 'UTC' },
        { name: JOBS.BILLING_RECONCILE },
      ],
      [
        'trial-notices',
        { pattern: 'pattern:CRON_TRIAL_NOTICES', tz: 'UTC' },
        { name: JOBS.TRIAL_NOTICES },
      ],
    ]);
  });

  it('rechecks its schedulers until destroyed', async () => {
    jest.useFakeTimers();
    const { worker, queue } = build();

    worker.onModuleInit();
    await jest.advanceTimersByTimeAsync(SCHEDULE_RECHECK_MS);
    expect(queue.getJobScheduler).toHaveBeenCalledTimes(4);

    worker.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(SCHEDULE_RECHECK_MS);
    expect(queue.getJobScheduler).toHaveBeenCalledTimes(4);
  });

  it('sends the trial emails, the payment reminders and the downgrade warnings hourly', async () => {
    const order: string[] = [];
    const sweeper = (name: string) => ({
      sweep: () => Promise.resolve(order.push(name)),
    });
    const worker = new BillingWorker(
      {} as Queue,
      {} as BillingWebhookService,
      {} as BillingReconciler,
      sweeper('trials') as unknown as TrialNotifier,
      sweeper('reminders') as unknown as PaymentReminders,
      sweeper('downgrades') as unknown as DowngradeWarner,
      {
        refreshIfStale: () => Promise.resolve(),
      } as unknown as PriceCatalog,
      {} as ConfigService<Env, true>,
      new RedisOutageLog(),
    );

    await worker.process({
      name: JOBS.TRIAL_NOTICES,
    } as Job<BillingEventPayload>);

    expect(order).toEqual(['trials', 'reminders', 'downgrades']);
  });
});
