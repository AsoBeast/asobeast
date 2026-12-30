import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job, Queue } from 'bullmq';
import { MetadataChangedPayload } from '@asobeast/shared';
import {
  AlertDeadlinePayload,
  DeliverAlertPayload,
  DeliverEmailPayload,
  JOBS,
} from '../jobs/jobs.types';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { Env } from '../config/env';
import type { AlertDeadline } from '../jobs/alert-deadline';
import type { ErrorTracking } from '../observability/error-tracking.service';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { PrismaService } from '../prisma/prisma.service';
import { SCHEDULE_RECHECK_MS } from '../jobs/schedule-registration';
import { RedisOutageLog } from '../redis/redis-outage-log';
import { ALERT_DELIVERY_JOB_OPTIONS } from './alert-delivery-flow';
import type { AlertFlushService } from './alert-flush.service';
import { AlertMail } from './alert-mail';
import type { AlertMailReader } from './alert-mail-reader';
import { alertBackoff, AlertsWorker } from './alerts.worker';
import type { DefaultAlertIntro } from './default-alert-intro';
import { EmailAlertUnsubscribe } from './email-alert-unsubscribe.service';
import { InstantAlertRelay } from './instant-alert-relay';
import { MailerService } from './mailer.service';
import { UTC_READER } from './report/moment-reader';
import { WebhookDelivery, WebhookRateLimitedError } from './webhook-delivery';

const utcReaders = {
  readerFor: () => Promise.resolve(UTC_READER),
} as unknown as AlertMailReader;

const relayScheduling = () => {
  const queue = {
    upsertJobScheduler: jest.fn().mockResolvedValue(undefined),
    closing: undefined as Promise<void> | undefined,
  };
  const relay = { relayEveryWorkspace: jest.fn().mockResolvedValue(0) };
  const alertDeadline = { enforce: jest.fn().mockResolvedValue(undefined) };
  const alertFlush = {
    flushEveryWorkspace: jest
      .fn()
      .mockResolvedValue({ flushed: 8, channels: 2, notifications: 3 }),
  };
  const tracking = { capture: jest.fn() };
  return {
    queue,
    relay,
    alertDeadline,
    alertFlush,
    tracking,
    doubles: [
      queue as unknown as Queue,
      relay as unknown as InstantAlertRelay,
      new RedisOutageLog(),
      alertDeadline as unknown as AlertDeadline,
      alertFlush as unknown as AlertFlushService,
      tracking as unknown as ErrorTracking,
    ] as const,
  };
};

const mockFetch = jest.fn<Promise<unknown>, unknown[]>();
jest.mock('undici', () => ({
  ...jest.requireActual<Record<string, unknown>>('undici'),
  fetch: (...args: unknown[]) => mockFetch(...args),
}));

const payload: MetadataChangedPayload = {
  event: 'metadata.changed',
  occurredAt: '2026-07-11T00:00:00.000Z',
  app: { id: 'app_1', name: 'Mine', isCompetitor: false },
  changes: [{ field: 'title', before: 'A', after: 'B' }],
};

function webhookJob(webhookId: string): Job<DeliverAlertPayload> {
  return {
    name: JOBS.DELIVER_ALERT,
    attemptsMade: 0,
    data: { webhookId, payload, workspaceId: 'ws_a' },
  } as unknown as Job<DeliverAlertPayload>;
}

function emailJob(emailAlertId: string): Job<DeliverEmailPayload> {
  return {
    name: JOBS.DELIVER_EMAIL,
    attemptsMade: 1,
    data: { emailAlertId, payload, workspaceId: 'ws_a' },
  } as unknown as Job<DeliverEmailPayload>;
}

const confirmedAlert = {
  email: 'ops@example.com',
  active: true,
  confirmedAt: new Date('2026-10-01T00:00:00.000Z'),
};

const FLUSH_JOB = {
  name: JOBS.FLUSH_ALERTS,
  data: {},
  timestamp: 1_797_737_400_000,
  opts: {},
} as Job;

describe('AlertsWorker', () => {
  const webhookFind = jest.fn();
  const emailFind = jest.fn();
  const deliveryCreate = jest.fn();
  const send = jest.fn();
  const claim = jest.fn();
  const restore = jest.fn();
  let worker: AlertsWorker;
  let delivery: WebhookDelivery;
  let workerAt: (origin: string | null) => AlertsWorker;

  beforeEach(() => {
    webhookFind.mockReset();
    emailFind.mockReset();
    deliveryCreate.mockReset().mockResolvedValue(undefined);
    mockFetch.mockReset();
    send.mockReset();
    claim.mockReset().mockResolvedValue(null);
    restore.mockReset().mockResolvedValue(undefined);
    const prisma = {
      webhook: { findUnique: webhookFind },
      emailAlert: { findUnique: emailFind },
      alertDelivery: { create: deliveryCreate },
    } as unknown as PrismaService;
    const mailer = { send, origin: null } as unknown as MailerService;
    delivery = new WebhookDelivery({
      get: () => false,
    } as unknown as ConfigService<Env, true>);
    const buildWorker = (origin: string | null) => {
      const linked = { send, origin } as unknown as MailerService;
      const unsubscribes = new EmailAlertUnsubscribe(
        { get: () => 's'.repeat(32) } as unknown as ConfigService<Env, true>,
        linked,
        prisma,
        {} as CrossTenantAccess,
      );
      return new AlertsWorker(
        prisma,
        delivery,
        linked,
        new WorkspaceContext(),
        new AlertMail(linked, unsubscribes, utcReaders),
        { claim, restore } as unknown as DefaultAlertIntro,
        ...relayScheduling().doubles,
      );
    };
    worker = buildWorker(mailer.origin);
    workerAt = buildWorker;
  });

  afterEach(() => delivery.onModuleDestroy());

  it('posts the payload and signs it when the webhook has a secret', async () => {
    webhookFind.mockResolvedValue({
      url: 'https://hooks.test/x',
      secret: 'topsecret',
      active: true,
    });
    mockFetch.mockResolvedValue({ ok: true, status: 200 });

    await worker.process(webhookJob('wh_1'));

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [URL, RequestInit];
    expect(url.toString()).toBe('https://hooks.test/x');
    const headers = init.headers as Record<string, string>;
    expect(headers['X-Asobeast-Event']).toBe('metadata.changed');
    expect(headers['X-Asobeast-Signature']).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(deliveryCreate).toHaveBeenCalledWith({
      data: {
        channel: 'webhook',
        webhookId: 'wh_1',
        event: 'metadata.changed',
        status: 'success',
        detail: null,
        attempt: 1,
      },
    });
  });

  it('omits the signature header without a secret', async () => {
    webhookFind.mockResolvedValue({
      url: 'https://hooks.test/x',
      secret: null,
      active: true,
    });
    mockFetch.mockResolvedValue({ ok: true, status: 200 });

    await worker.process(webhookJob('wh_1'));

    const [, init] = mockFetch.mock.calls[0] as [URL, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers).not.toHaveProperty('X-Asobeast-Signature');
  });

  it('throws so bullmq retries when the endpoint returns a non-2xx', async () => {
    webhookFind.mockResolvedValue({
      url: 'https://hooks.test/x',
      secret: null,
      active: true,
    });
    mockFetch.mockResolvedValue({ ok: false, status: 500 });

    await expect(worker.process(webhookJob('wh_1'))).rejects.toThrow();
    const [{ data }] = deliveryCreate.mock.calls[0] as [
      { data: { status: string; detail: string; attempt: number } },
    ];
    expect(data.status).toBe('failed');
    expect(data.detail).toContain('500');
    expect(data.attempt).toBe(1);
  });

  it('completes silently and logs nothing when the webhook was deleted mid-flight', async () => {
    webhookFind.mockResolvedValue(null);

    await expect(worker.process(webhookJob('wh_1'))).resolves.toBeUndefined();
    expect(mockFetch).not.toHaveBeenCalled();
    expect(deliveryCreate).not.toHaveBeenCalled();
  });

  it('posts nothing once the webhook was paused', async () => {
    webhookFind.mockResolvedValue({
      url: 'https://hooks.test/x',
      secret: null,
      active: false,
    });

    await expect(worker.process(webhookJob('wh_1'))).resolves.toBeUndefined();
    expect(mockFetch).not.toHaveBeenCalled();
    expect(deliveryCreate).not.toHaveBeenCalled();
  });

  it('never reaches the network for a webhook that points at a private address', async () => {
    webhookFind.mockResolvedValue({
      url: 'http://169.254.169.254/latest/meta-data/',
      secret: null,
      active: true,
    });

    await expect(worker.process(webhookJob('wh_1'))).rejects.toThrow(
      /private or reserved/,
    );
    expect(mockFetch).not.toHaveBeenCalled();
    const [{ data }] = deliveryCreate.mock.calls[0] as [
      { data: { status: string } },
    ];
    expect(data.status).toBe('failed');
  });

  it('sends a formatted email for an email job', async () => {
    emailFind.mockResolvedValue(confirmedAlert);
    send.mockResolvedValue(undefined);

    await worker.process(emailJob('ea_1'));

    expect(send).toHaveBeenCalledTimes(1);
    const [{ to, subject }] = send.mock.calls[0] as [
      { to: string; subject: string },
    ];
    expect(to).toBe('ops@example.com');
    expect(subject).toContain('[asobeast]');
    expect(deliveryCreate).toHaveBeenCalledWith({
      data: {
        channel: 'email',
        emailAlertId: 'ea_1',
        event: 'metadata.changed',
        status: 'success',
        detail: null,
        attempt: 2,
      },
    });
  });

  it('logs a failed row and throws so bullmq retries when the mailer fails', async () => {
    emailFind.mockResolvedValue(confirmedAlert);
    send.mockRejectedValue(new Error('smtp down'));

    await expect(worker.process(emailJob('ea_1'))).rejects.toThrow('smtp down');
    const [{ data }] = deliveryCreate.mock.calls[0] as [
      { data: { channel: string; status: string; detail: string } },
    ];
    expect(data.channel).toBe('email');
    expect(data.status).toBe('failed');
    expect(data.detail).toBe('smtp down');
  });

  it('completes silently and logs nothing when the email alert was deleted mid-flight', async () => {
    emailFind.mockResolvedValue(null);

    await expect(worker.process(emailJob('ea_1'))).resolves.toBeUndefined();
    expect(send).not.toHaveBeenCalled();
    expect(deliveryCreate).not.toHaveBeenCalled();
  });

  it('skips an alert that was unsubscribed after the job was queued', async () => {
    emailFind.mockResolvedValue({ ...confirmedAlert, active: false });

    await expect(worker.process(emailJob('ea_1'))).resolves.toBeUndefined();
    expect(send).not.toHaveBeenCalled();
    expect(deliveryCreate).not.toHaveBeenCalled();
  });

  it('skips an alert whose recipient never confirmed', async () => {
    emailFind.mockResolvedValue({ ...confirmedAlert, confirmedAt: null });

    await expect(worker.process(emailJob('ea_1'))).resolves.toBeUndefined();
    expect(send).not.toHaveBeenCalled();
    expect(deliveryCreate).not.toHaveBeenCalled();
  });

  it('offers one click unsubscribe and a footer link over https', async () => {
    emailFind.mockResolvedValue(confirmedAlert);
    send.mockResolvedValue(undefined);

    await workerAt('https://aso.example.com').process(emailJob('ea_1'));

    const [{ headers, html }] = send.mock.calls[0] as [
      { headers: Record<string, string>; html: string },
    ];
    expect(headers['List-Unsubscribe']).toMatch(
      /^<https:\/\/aso\.example\.com\/api\/backend\/email-alerts\/ea_1\/unsubscribe\?token=[\w-]{43}>$/,
    );
    expect(headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(html).toContain(
      'https://aso.example.com/unsubscribe?alert=ea_1&amp;token=',
    );
  });

  it('keeps the footer link but no one click headers over plain http', async () => {
    emailFind.mockResolvedValue(confirmedAlert);
    send.mockResolvedValue(undefined);

    await workerAt('http://localhost:3000').process(emailJob('ea_1'));

    const [{ headers, html }] = send.mock.calls[0] as [
      { headers: Record<string, string>; html: string },
    ];
    expect(headers).toEqual({});
    expect(html).toContain('/unsubscribe?alert=ea_1');
  });

  it('logs a failed row and throws so bullmq retries when the email cannot be composed', async () => {
    emailFind.mockResolvedValue(confirmedAlert);
    jest
      .spyOn(AlertMail.prototype, 'compose')
      .mockRejectedValueOnce(new Error('template broke'));

    await expect(worker.process(emailJob('ea_1'))).rejects.toThrow(
      'template broke',
    );
    expect(send).not.toHaveBeenCalled();
    const [{ data }] = deliveryCreate.mock.calls[0] as [
      { data: { status: string; detail: string } },
    ];
    expect(data.status).toBe('failed');
    expect(data.detail).toBe('template broke');
  });
});

describe('alertBackoff', () => {
  it.each([
    [1, 60_000],
    [2, 5 * 60_000],
    [3, 15 * 60_000],
    [4, 30 * 60_000],
    [5, 3_600_000],
    [6, 2 * 3_600_000],
    [7, 3 * 3_600_000],
    [8, 4 * 3_600_000],
  ])('waits the scheduled time after attempt %i', (attemptsMade, wait) => {
    expect(alertBackoff(attemptsMade, 'custom', new Error('x'))).toBe(wait);
  });

  it('keeps trying for about eleven hours before it gives up', () => {
    const waits = Array.from(
      { length: ALERT_DELIVERY_JOB_OPTIONS.attempts - 1 },
      (_, index) => alertBackoff(index + 1),
    );

    expect(ALERT_DELIVERY_JOB_OPTIONS.attempts).toBe(9);
    expect(waits.reduce((sum, wait) => sum + wait, 0)).toBe(39_060_000);
  });

  it('never waits less than scheduled when a service asks for a shorter wait', () => {
    expect(
      alertBackoff(1, 'custom', new WebhookRateLimitedError(1_000, 'x')),
    ).toBe(60_000);
  });

  it('waits as long as a rate limited service asked when that is longer', () => {
    expect(
      alertBackoff(1, 'custom', new WebhookRateLimitedError(600_000, 'x')),
    ).toBe(600_000);
  });

  it('waits the last scheduled time for an attempt past the table', () => {
    expect(alertBackoff(12)).toBe(4 * 3_600_000);
  });
});

describe('AlertsWorker essential alerts intro', () => {
  const emailFind = jest.fn();
  const send = jest.fn();
  const claim = jest.fn();
  const restore = jest.fn();
  let worker: AlertsWorker;
  const compose = jest.spyOn(AlertMail.prototype, 'compose');

  beforeEach(() => {
    emailFind.mockReset();
    send.mockReset().mockResolvedValue(undefined);
    claim.mockReset();
    restore.mockReset().mockResolvedValue(undefined);
    compose.mockReset().mockResolvedValue({
      to: 'ops@example.com',
      subject: 's',
      html: 'h',
      text: 't',
      headers: {},
    });
    const prisma = {
      emailAlert: { findUnique: emailFind },
      alertDelivery: { create: jest.fn().mockResolvedValue(undefined) },
    } as unknown as PrismaService;
    const mailer = { send, origin: null } as unknown as MailerService;
    worker = new AlertsWorker(
      prisma,
      {} as WebhookDelivery,
      mailer,
      new WorkspaceContext(),
      new AlertMail(mailer, {} as EmailAlertUnsubscribe, utcReaders),
      { claim, restore } as unknown as DefaultAlertIntro,
      ...relayScheduling().doubles,
    );
  });

  afterAll(() => compose.mockRestore());

  const essential = { ...confirmedAlert, defaultOrigin: true };

  it('opens the first email of an essential alert with the sentence', async () => {
    emailFind.mockResolvedValue(essential);
    claim.mockResolvedValue(new Date());

    await worker.process(emailJob('ea_1'));

    expect(claim).toHaveBeenCalledWith('ea_1');
    expect(compose).toHaveBeenCalledWith('ea_1', 'ops@example.com', payload, {
      intro: true,
    });
  });

  it('sends a later email without the sentence', async () => {
    emailFind.mockResolvedValue(essential);
    claim.mockResolvedValue(null);

    await worker.process(emailJob('ea_1'));

    expect(compose).toHaveBeenCalledWith('ea_1', 'ops@example.com', payload, {
      intro: false,
    });
  });

  it('gives the sentence back when the send fails', async () => {
    const claimedAt = new Date();
    emailFind.mockResolvedValue(essential);
    claim.mockResolvedValue(claimedAt);
    send.mockRejectedValue(new Error('smtp down'));

    await expect(worker.process(emailJob('ea_1'))).rejects.toThrow('smtp down');
    expect(restore).toHaveBeenCalledWith('ea_1', claimedAt);
  });

  it('never claims for an alert someone made by hand', async () => {
    emailFind.mockResolvedValue({ ...confirmedAlert, defaultOrigin: false });

    await worker.process(emailJob('ea_1'));

    expect(claim).not.toHaveBeenCalled();
  });
});

describe('AlertsWorker relay scheduling', () => {
  const build = () => {
    const scheduling = relayScheduling();
    const worker = new AlertsWorker(
      {} as PrismaService,
      {} as WebhookDelivery,
      {} as MailerService,
      new WorkspaceContext(),
      {} as AlertMail,
      {} as DefaultAlertIntro,
      ...scheduling.doubles,
    );
    return { worker, ...scheduling };
  };

  afterEach(() => jest.restoreAllMocks());

  it('routes the relay job to the relay without a workspace scope', async () => {
    const { worker, relay } = build();

    await worker.process({ name: JOBS.RELAY_ALERTS, data: {} } as Job<
      DeliverAlertPayload | DeliverEmailPayload
    >);

    expect(relay.relayEveryWorkspace).toHaveBeenCalledTimes(1);
  });

  it('hands the alert deadline of a day to its service', async () => {
    const { worker, alertDeadline, relay } = build();
    const deadline = {
      name: JOBS.ALERT_DEADLINE,
      data: { date: '2026-12-20' },
    } as Job<AlertDeadlinePayload>;

    await worker.process(deadline);

    expect(alertDeadline.enforce).toHaveBeenCalledWith(deadline);
    expect(relay.relayEveryWorkspace).not.toHaveBeenCalled();
  });

  it('flushes every workspace for the job the completion queued', async () => {
    const { worker, alertFlush, alertDeadline } = build();
    const log = jest.spyOn(Logger.prototype, 'log').mockReturnValue();

    await worker.process(FLUSH_JOB);

    expect(alertFlush.flushEveryWorkspace).toHaveBeenCalledTimes(1);
    expect(alertFlush.flushEveryWorkspace).toHaveBeenCalledWith(
      new Date(FLUSH_JOB.timestamp),
    );
    expect(alertDeadline.enforce).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(
      'alerts sent after the daily run {"flushed":8,"channels":2,"notifications":3}',
    );
  });

  it('fails the flush job when a workspace cannot be flushed', async () => {
    const { worker, alertFlush } = build();
    alertFlush.flushEveryWorkspace.mockRejectedValue(
      new Error('workspace ws_two failed to flush'),
    );

    await expect(worker.process(FLUSH_JOB)).rejects.toThrow(
      'workspace ws_two failed to flush',
    );
  });

  it.each([
    [JOBS.ALERT_DEADLINE, 1, undefined, 1],
    [JOBS.ALERT_DEADLINE, 2, undefined, 0],
    [JOBS.ALERT_DEADLINE, 9, Date.now(), 1],
    [JOBS.FLUSH_ALERTS, 1, undefined, 1],
    [JOBS.FLUSH_ALERTS, 4, undefined, 0],
    [JOBS.FLUSH_ALERTS, 9, Date.now(), 1],
    [JOBS.DELIVER_ALERT, 9, Date.now(), 0],
    [JOBS.DELIVER_EMAIL, 3, undefined, 0],
    [JOBS.DELIVER_EMAIL, 9, Date.now(), 1],
    [JOBS.RELAY_ALERTS, 1, Date.now(), 0],
  ])(
    'reports a failed %s job after attempt %i that finished at %s %i times',
    (name, attemptsMade, finishedOn, reports) => {
      const { worker, tracking } = build();

      worker.onFailed(
        {
          name,
          queueName: 'alerts',
          attemptsMade,
          finishedOn,
          data: { workspaceId: 'ws_a', emailAlertId: 'ea_1' },
        } as Job,
        new Error('no database'),
      );

      expect(tracking.capture).toHaveBeenCalledTimes(reports);
    },
  );

  it('reports an undelivered alert email by its id, never by its address', () => {
    const { worker, tracking } = build();

    worker.onFailed(
      {
        name: JOBS.DELIVER_EMAIL,
        queueName: 'alerts',
        attemptsMade: 9,
        finishedOn: Date.now(),
        data: { workspaceId: 'ws_a', emailAlertId: 'ea_1', payload },
      } as unknown as Job,
      new Error('550 5.1.1 <ops@example.com>: Recipient address rejected'),
    );

    expect(tracking.capture).toHaveBeenCalledTimes(1);
    const [[error, context]] = tracking.capture.mock.calls as [
      [Error, unknown],
    ];
    expect(error.message).toBe(
      'an alert email was not delivered and will not be tried again',
    );
    expect(error.cause).toBeUndefined();
    expect(context).toEqual({
      transaction: JOBS.DELIVER_EMAIL,
      tags: {
        job: JOBS.DELIVER_EMAIL,
        queue: 'alerts',
        workspace: 'ws_a',
        emailAlert: 'ea_1',
      },
    });
  });

  it('reports no job that BullMQ can no longer name', () => {
    const { worker, tracking } = build();

    worker.onFailed(undefined, new Error('stalled'));

    expect(tracking.capture).not.toHaveBeenCalled();
  });

  it('registers the relay scheduler every 15 seconds with one attempt', async () => {
    const { worker, queue } = build();

    await worker.registerSchedules();

    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      JOBS.RELAY_ALERTS,
      { every: 15_000 },
      {
        name: JOBS.RELAY_ALERTS,
        opts: { attempts: 1, removeOnComplete: true, removeOnFail: 100 },
      },
    );
  });

  it('boots without waiting for redis to register the relay scheduler', () => {
    const { worker, queue } = build();
    queue.upsertJobScheduler.mockReturnValue(new Promise(() => {}));

    expect(worker.onModuleInit()).toBeUndefined();
    expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(1);
  });

  it('stops rechecking the relay scheduler once destroyed', async () => {
    jest.useFakeTimers();
    const { worker, queue } = build();

    worker.onModuleInit();
    await worker.schedulesRegistered();
    worker.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(SCHEDULE_RECHECK_MS);

    expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('reports a failed registration without throwing from onModuleInit', async () => {
    const { worker, queue } = build();
    const warn = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
    queue.upsertJobScheduler.mockImplementation(() => {
      queue.closing = Promise.resolve();
      return Promise.reject(new Error('Connection is closed.'));
    });

    expect(worker.onModuleInit()).toBeUndefined();
    await new Promise((resolve) => setImmediate(resolve));

    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/^redis is unreachable.*Connection is closed\.$/),
    );
  });
});
