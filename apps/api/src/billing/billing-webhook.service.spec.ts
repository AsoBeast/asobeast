import {
  BadRequestException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { UnrecoverableError } from 'bullmq';
import type Stripe from 'stripe';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { BillingWebhookService } from './billing-webhook.service';
import { AccountNotifier } from './account-notifier.service';
import { BillingEventQueue } from './billing-event-queue';
import { PriceCatalog } from './price-catalog';
import type { FirstPayment } from './first-payment';
import { ScheduledPlans } from './scheduled-plan';
import type { UnpaidRecovery } from './unpaid-recovery';
import type { TrialStarts } from './trial-starts';
import { StripeService } from './stripe.service';
import { WORKSPACE_METADATA_KEY } from './workspace-link';

const WORKSPACE = 'ws_paid';
const PERIOD_END = 1_800_000_000;

const CONFIG = {
  STRIPE_WEBHOOK_SECRET: 'whsec_test',
  STRIPE_PRICE_INDIE_MONTHLY: 'price_indie_month',
  STRIPE_PRICE_ULTIMATE_MONTHLY: 'price_ultimate_month',
};

const config = {
  get: (key: keyof typeof CONFIG) => CONFIG[key],
} as unknown as ConfigService<Env, true>;

const subscriptionOf = (over: Record<string, unknown> = {}) =>
  ({
    id: 'sub_1',
    status: 'active',
    cancel_at_period_end: false,
    customer: 'cus_1',
    metadata: { [WORKSPACE_METADATA_KEY]: WORKSPACE },
    items: {
      data: [
        {
          current_period_end: PERIOD_END,
          price: { id: 'price_indie_month' },
        },
      ],
    },
    ...over,
  }) as unknown as Stripe.Subscription;

const eventOf = (over: Partial<Stripe.Event> = {}): Stripe.Event =>
  ({
    id: 'evt_1',
    type: 'customer.subscription.updated',
    created: 1_700_000_000,
    data: { object: subscriptionOf() },
    ...over,
  }) as Stripe.Event;

const lastOutcome = (update: jest.Mock): unknown => {
  const calls = update.mock.calls as [{ data: { outcome?: unknown } }][];
  return calls.at(-1)?.[0].data.outcome;
};

describe('BillingWebhookService', () => {
  const build = (
    over: {
      stored?: Record<string, unknown> | null;
      workspace?: Record<string, unknown> | null;
      subscription?: Stripe.Subscription;
      schedule?: Stripe.SubscriptionSchedule;
      retrieveFails?: Error;
      emptyCatalog?: boolean;
      catalog?: PriceCatalog;
      duplicate?: boolean;
      neverPaid?: boolean;
    } = {},
  ) => {
    const create = jest.fn(() =>
      over.duplicate
        ? Promise.reject(
            new Prisma.PrismaClientKnownRequestError('duplicate', {
              code: 'P2002',
              clientVersion: 'test',
            }),
          )
        : Promise.resolve({}),
    );
    const update = jest.fn().mockResolvedValue({});
    const workspaceUpdate = jest.fn().mockResolvedValue({ count: 1 });
    const constructEvent = jest.fn().mockReturnValue(eventOf());
    const notify = jest.fn().mockResolvedValue('delivered');
    const enqueue = jest.fn().mockResolvedValue(undefined);
    const settle = jest.fn().mockResolvedValue({ outcome: 'skipped' });
    const record = jest
      .fn()
      .mockResolvedValue(over.neverPaid ? null : new Date('2026-09-01'));
    const notifier = {
      notify,
    } as unknown as AccountNotifier;

    const prisma = {
      billingEvent: {
        create,
        update,
        findUnique: jest.fn(() =>
          Promise.resolve(over.stored === undefined ? null : over.stored),
        ),
      },
      workspace: {
        findUnique: jest.fn(() =>
          Promise.resolve(
            over.workspace === undefined
              ? {
                  id: WORKSPACE,
                  subscriptionEventAt: null,
                  dunningNotifiedAt: null,
                }
              : over.workspace,
          ),
        ),
        updateMany: workspaceUpdate,
      },
    } as unknown as PrismaService;

    const stripe = {
      enabled: true,
      constructEvent,
      retrieveSubscription: jest.fn(() =>
        over.retrieveFails
          ? Promise.reject(over.retrieveFails)
          : Promise.resolve(over.subscription ?? subscriptionOf()),
      ),
      retrieveSchedule: jest.fn(() => Promise.resolve(over.schedule)),
    } as unknown as StripeService;
    const prices =
      over.catalog ??
      new PriceCatalog(
        over.emptyCatalog
          ? ({ get: () => undefined } as unknown as ConfigService<Env, true>)
          : config,
        { enabled: false } as StripeService,
      );

    const service = new BillingWebhookService(
      stripe,
      prices,
      prisma,
      {
        becauseThisWorkIsNotOwnedByOneWorkspace: <T>(
          _justification: string,
          work: () => Promise<T>,
        ) => work(),
      } as unknown as CrossTenantAccess,
      notifier,
      config,
      { enqueue } as unknown as BillingEventQueue,
      { settle } as unknown as TrialStarts,
      { record } as unknown as FirstPayment,
      {
        settled: (held: Stripe.Subscription) => Promise.resolve(held),
      } as unknown as UnpaidRecovery,
      new ScheduledPlans(stripe, prices),
    );

    return {
      settle,
      record,
      service,
      create,
      update,
      workspaceUpdate,
      constructEvent,
      notify,
      enqueue,
    };
  };

  it('refuses a delivery with no signature', () => {
    const { service } = build();

    expect(() => service.verify(Buffer.from('{}'), undefined)).toThrow(
      BadRequestException,
    );
  });

  it('refuses a delivery whose signature does not verify', () => {
    const { service, constructEvent } = build();
    constructEvent.mockImplementation(() => {
      throw new Error('no signatures found matching the expected signature');
    });

    expect(() => service.verify(Buffer.from('{}'), 'sig')).toThrow(
      BadRequestException,
    );
  });

  it('refuses every delivery when billing is not configured', () => {
    const service = new BillingWebhookService(
      { enabled: false } as unknown as StripeService,
      new PriceCatalog(config, { enabled: false } as StripeService),
      {} as unknown as PrismaService,
      {} as unknown as CrossTenantAccess,
      {} as unknown as AccountNotifier,
      { get: () => undefined } as unknown as ConfigService<Env, true>,
      {} as unknown as BillingEventQueue,
      {} as unknown as TrialStarts,
      {} as unknown as FirstPayment,
      {
        settled: (held: Stripe.Subscription) => Promise.resolve(held),
      } as unknown as UnpaidRecovery,
      {} as unknown as ScheduledPlans,
    );

    expect(() => service.verify(Buffer.from('{}'), 'sig')).toThrow(
      ServiceUnavailableException,
    );
  });

  it('records a first delivery and asks for it to be processed', async () => {
    const { service, create } = build();

    await expect(service.receive(eventOf())).resolves.toEqual({
      received: true,
      pending: true,
    });
    expect(create).toHaveBeenCalled();
  });

  it('asks a replay of an unprocessed delivery to be processed again', async () => {
    const { service } = build({
      duplicate: true,
      stored: { id: 'evt_1', processedAt: null },
    });

    await expect(service.receive(eventOf())).resolves.toEqual({
      received: true,
      pending: true,
    });
  });

  it('acknowledges a replay of an applied delivery without asking for more work', async () => {
    const { service } = build({
      duplicate: true,
      stored: { id: 'evt_1', processedAt: new Date() },
    });

    await expect(service.receive(eventOf())).resolves.toEqual({
      received: true,
      pending: false,
    });
  });

  it('names how a replayed delivery already settled', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const { service } = build({
      duplicate: true,
      stored: { id: 'evt_1', processedAt: new Date(), outcome: 'orphaned' },
    });

    await service.receive(eventOf());

    expect(log).toHaveBeenCalledWith(
      'stripe event evt_1 was already received and is already settled as orphaned',
    );
    log.mockRestore();
  });

  it('asks for processing when the stored receipt is gone', async () => {
    const { service } = build({ duplicate: true, stored: null });

    await expect(service.receive(eventOf())).resolves.toEqual({
      received: true,
      pending: true,
    });
  });

  it('applies a stored event onto the workspace it names', async () => {
    const { service, workspaceUpdate } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
    });

    await service.process('evt_1');

    const [args] = workspaceUpdate.mock.calls[0] as [
      { where: { id: string }; data: Record<string, unknown> },
    ];
    expect(args.where.id).toBe(WORKSPACE);
    expect(args.data).toMatchObject({
      plan: 'indie',
      subscriptionId: 'sub_1',
      subscriptionStatus: 'active',
      cancelAtPeriodEnd: false,
      billingCustomerId: 'cus_1',
      planExpiresAt: new Date(PERIOD_END * 1000),
    });
  });

  it('settles the trial claims after the projection it applied', async () => {
    const { service, settle, workspaceUpdate } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
    });

    await service.process('evt_1');

    expect(settle).toHaveBeenCalledWith(
      expect.objectContaining({ id: WORKSPACE }),
      expect.objectContaining({ id: 'sub_1' }),
    );
    expect(workspaceUpdate.mock.invocationCallOrder[0]).toBeLessThan(
      settle.mock.invocationCallOrder[0],
    );
  });

  it.each([
    [
      'an event older than the state',
      {
        id: WORKSPACE,
        subscriptionEventAt: new Date(1_900_000_000 * 1000),
      },
    ],
    ['a subscription it cannot place', null],
  ])('settles no claim for %s', async (_label, workspace) => {
    const { service, settle } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      workspace,
    });

    await service.process('evt_1');

    expect(settle).not.toHaveBeenCalled();
  });

  it('ignores every later event of a trial the workspace was refused', async () => {
    const { service, settle, workspaceUpdate, update, record } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      workspace: {
        id: WORKSPACE,
        billingCustomerId: 'cus_1',
        trialRefusedSubscriptionId: 'sub_1',
      },
      subscription: subscriptionOf({ status: 'canceled' }),
    });

    await service.process('evt_1');

    expect(workspaceUpdate).not.toHaveBeenCalled();
    expect(settle).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(lastOutcome(update)).toBe('ignored');
  });

  it('projects a later subscription of a workspace that was refused a trial', async () => {
    const { service, workspaceUpdate } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      workspace: {
        id: WORKSPACE,
        billingCustomerId: 'cus_1',
        trialRefusedSubscriptionId: 'sub_refused',
      },
    });

    await service.process('evt_1');

    expect(workspaceUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { trialRefusedSubscriptionId: null },
            { trialRefusedSubscriptionId: { not: 'sub_1' } },
          ],
        }) as Record<string, unknown>,
      }),
    );
  });

  it('records the first payment before the ordering guard', async () => {
    const { service, record, workspaceUpdate, update } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      workspace: {
        id: WORKSPACE,
        subscriptionEventAt: new Date(1_900_000_000 * 1000),
      },
    });

    await service.process('evt_1');

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ id: WORKSPACE }),
      expect.objectContaining({ id: 'sub_1' }),
    );
    expect(workspaceUpdate).not.toHaveBeenCalled();
    expect(lastOutcome(update)).toBe('ignored');
  });

  it('pauses a past_due trial that never paid and says the payment did not go through', async () => {
    const { service, notify, workspaceUpdate } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      subscription: subscriptionOf({ status: 'past_due' }),
      neverPaid: true,
    });

    await service.process('evt_1');

    expect(notify).toHaveBeenCalledWith(
      WORKSPACE,
      'billing.trial_charge_failed',
      expect.objectContaining({
        subject:
          'Your asobeast trial ended, but the payment did not go through',
      }) as Record<string, unknown>,
    );
    const [, , mail] = notify.mock.calls[0] as [
      string,
      string,
      { body: string[] },
    ];
    expect(mail.body[0]).toContain('your Indie plan, $10 per month,');
    const [args] = workspaceUpdate.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(args.data.plan).toBe('free');
    expect(args.data.dunningNotifiedAt).toBeInstanceOf(Date);
  });

  it('still tells of a declined first charge whose price it does not know', async () => {
    const { service, notify, workspaceUpdate } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      subscription: subscriptionOf({
        status: 'past_due',
        items: {
          data: [
            { current_period_end: PERIOD_END, price: { id: 'price_retired' } },
          ],
        },
      }),
      neverPaid: true,
    });

    await service.process('evt_1');

    const [, event, mail] = notify.mock.calls[0] as [
      string,
      string,
      { body: string[] },
    ];
    expect(event).toBe('billing.trial_charge_failed');
    expect(mail.body[0]).toContain('The first charge of your plan did not');
    expect(workspaceUpdate).toHaveBeenCalled();
  });

  it('reopens truncated capacity when a paid plan takes effect', async () => {
    const { service, workspaceUpdate } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
    });

    await service.process('evt_1');

    const [args] = workspaceUpdate.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(args.data).toMatchObject({
      overLimitSince: null,
      overLimitNotifiedAt: null,
    });
  });

  it('leaves the over-limit clock alone when the plan drops to free', async () => {
    const { service, workspaceUpdate } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      subscription: subscriptionOf({ status: 'canceled' }),
    });

    await service.process('evt_1');

    const [args] = workspaceUpdate.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(args.data).not.toHaveProperty('overLimitSince');
  });

  it('warns the owner the first time a charge fails', async () => {
    const { service, notify, workspaceUpdate } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      subscription: subscriptionOf({ status: 'past_due' }),
    });

    await service.process('evt_1');

    expect(notify).toHaveBeenCalledWith(
      WORKSPACE,
      'billing.payment_failed',
      expect.objectContaining({
        subject: 'Your asobeast payment did not go through',
      }) as Record<string, unknown>,
    );
    const [args] = workspaceUpdate.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(args.data.dunningNotifiedAt).toBeInstanceOf(Date);
    expect(args.data.plan).toBe('indie');
  });

  it('leaves dunning unmarked when the warning could not be sent', async () => {
    const { service, workspaceUpdate, notify } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      subscription: subscriptionOf({ status: 'past_due' }),
    });
    notify.mockResolvedValue('failed');

    await service.process('evt_1');

    const [args] = workspaceUpdate.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(args.data).not.toHaveProperty('dunningNotifiedAt');
    expect(args.data.subscriptionStatus).toBe('past_due');
  });

  it('warns only once through the whole retry window', async () => {
    const { service, notify } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      subscription: subscriptionOf({ status: 'past_due' }),
      workspace: {
        id: WORKSPACE,
        subscriptionEventAt: null,
        dunningNotifiedAt: new Date('2026-08-01T00:00:00.000Z'),
      },
    });

    await service.process('evt_1');

    expect(notify).not.toHaveBeenCalled();
  });

  it('clears the dunning flag the moment payment recovers', async () => {
    const { service, workspaceUpdate } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      workspace: {
        id: WORKSPACE,
        subscriptionEventAt: null,
        dunningNotifiedAt: new Date('2026-08-01T00:00:00.000Z'),
      },
    });

    await service.process('evt_1');

    const [args] = workspaceUpdate.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(args.data).toMatchObject({ dunningNotifiedAt: null });
  });

  it('leaves a sent downgrade warning alone when nothing pending changed', async () => {
    const { service, workspaceUpdate } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      workspace: {
        id: WORKSPACE,
        subscriptionEventAt: null,
        dunningNotifiedAt: null,
        pendingPlan: null,
        downgradeWarnedAt: new Date('2026-08-01T00:00:00.000Z'),
      },
    });

    await service.process('evt_1');

    const [args] = workspaceUpdate.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(args.data).not.toHaveProperty('downgradeWarnedAt');
    expect(args.data).not.toHaveProperty('pendingPlan');
  });

  it('records the plan a schedule names for after the event', async () => {
    const event = eventOf();
    const { service, workspaceUpdate } = build({
      stored: { id: 'evt_1', processedAt: null, payload: event },
      subscription: { ...subscriptionOf(), schedule: 'sub_sched_1' },
      schedule: {
        phases: [
          {
            start_date: event.created + 1,
            items: [{ price: 'price_indie_month' }],
          },
        ],
      } as unknown as Stripe.SubscriptionSchedule,
      workspace: {
        id: WORKSPACE,
        subscriptionEventAt: null,
        dunningNotifiedAt: null,
        pendingPlan: null,
        downgradeWarnedAt: new Date('2026-08-01T00:00:00.000Z'),
      },
    });

    await service.process('evt_1');

    const [args] = workspaceUpdate.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(args.data).toMatchObject({
      pendingPlan: 'indie',
      downgradeWarnedAt: null,
    });
  });

  it('ignores an event older than the state already stored', async () => {
    const { service, workspaceUpdate } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      workspace: {
        id: WORKSPACE,
        subscriptionEventAt: new Date(1_900_000_000 * 1000),
      },
    });

    await service.process('evt_1');

    expect(workspaceUpdate).not.toHaveBeenCalled();
  });

  it('never applies the same stored event twice', async () => {
    const { service, workspaceUpdate } = build({
      stored: { id: 'evt_1', processedAt: new Date(), payload: eventOf() },
    });

    await service.process('evt_1');

    expect(workspaceUpdate).not.toHaveBeenCalled();
  });

  it('ignores an event type it does not act on', async () => {
    const { service, workspaceUpdate, update } = build({
      stored: {
        id: 'evt_1',
        processedAt: null,
        payload: eventOf({ type: 'customer.discount.created' }),
      },
    });

    await service.process('evt_1');

    expect(workspaceUpdate).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ failure: null }) as Record<
          string,
          unknown
        >,
      }),
    );
  });

  it('settles a subscription it cannot place as orphaned without retrying', async () => {
    const { service, update, workspaceUpdate } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      workspace: null,
    });

    await expect(service.process('evt_1')).resolves.toBeUndefined();

    expect(update).toHaveBeenCalledWith({
      where: { id: 'evt_1' },
      data: {
        processedAt: expect.any(Date) as Date,
        outcome: 'orphaned',
        failure: null,
      },
    });
    expect(workspaceUpdate).not.toHaveBeenCalled();
  });

  it('settles a subscription another customer owns as orphaned', async () => {
    const { service, update, workspaceUpdate } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      workspace: {
        id: WORKSPACE,
        subscriptionEventAt: null,
        dunningNotifiedAt: null,
        billingCustomerId: 'cus_someone_else',
      },
    });

    await expect(service.process('evt_1')).resolves.toBeUndefined();

    expect(lastOutcome(update)).toBe('orphaned');
    expect(workspaceUpdate).not.toHaveBeenCalled();
  });

  it('keeps a customer that replaced the validated one while the event was applied', async () => {
    const { service, update, workspaceUpdate } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      workspace: {
        id: WORKSPACE,
        subscriptionEventAt: null,
        dunningNotifiedAt: null,
        billingCustomerId: 'cus_1',
      },
    });
    const row: Record<string, unknown> = { billingCustomerId: 'cus_replaced' };
    workspaceUpdate.mockImplementation(
      ({
        where,
        data,
      }: {
        where: { billingCustomerId?: string | null };
        data: Record<string, unknown>;
      }) => {
        if (
          'billingCustomerId' in where &&
          where.billingCustomerId !== row.billingCustomerId
        ) {
          return Promise.resolve({ count: 0 });
        }
        Object.assign(row, data);
        return Promise.resolve({ count: 1 });
      },
    );

    await expect(service.process('evt_1')).rejects.toThrow(/changed/);

    expect(row.billingCustomerId).toBe('cus_replaced');
    expect(lastOutcome(update)).toBeUndefined();
  });

  it('names the orphaned settlement in its log line', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const { service } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      workspace: null,
    });

    await service.process('evt_1');

    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/sub_1 on customer cus_1 .*orphaned/),
    );
    warn.mockRestore();
  });

  it('records applied, and ignored for an unhandled type or an older event', async () => {
    const applied = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
    });
    await applied.service.process('evt_1');
    expect(lastOutcome(applied.update)).toBe('applied');

    const unhandled = build({
      stored: {
        id: 'evt_1',
        processedAt: null,
        payload: eventOf({ type: 'customer.discount.created' }),
      },
    });
    await unhandled.service.process('evt_1');
    expect(lastOutcome(unhandled.update)).toBe('ignored');

    const older = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      workspace: {
        id: WORKSPACE,
        subscriptionEventAt: new Date(1_900_000_000 * 1000),
      },
    });
    await older.service.process('evt_1');
    expect(lastOutcome(older.update)).toBe('ignored');
  });

  it('revokes the plan when the subscription is unpaid', async () => {
    const { service, workspaceUpdate } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      subscription: subscriptionOf({ status: 'unpaid' }),
    });

    await service.process('evt_1');

    const [args] = workspaceUpdate.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(args.data).toMatchObject({
      plan: 'free',
      subscriptionStatus: 'unpaid',
    });
  });

  it('records the failure when an unknown price blocks provisioning', async () => {
    const { service, update } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      subscription: subscriptionOf({
        items: {
          data: [
            { current_period_end: PERIOD_END, price: { id: 'price_mystery' } },
          ],
        },
      }),
    });

    await expect(service.process('evt_1')).rejects.toThrow(/price_mystery/);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          failure: expect.stringContaining('price_mystery') as string,
        }) as Record<string, unknown>,
      }),
    );
  });

  it('revokes a cancelled subscription whose price has left the catalog', async () => {
    const { service, update, workspaceUpdate } = build({
      stored: { id: 'evt_1', processedAt: null, payload: eventOf() },
      subscription: subscriptionOf({
        status: 'canceled',
        items: {
          data: [
            { current_period_end: PERIOD_END, price: { id: 'price_retired' } },
          ],
        },
      }),
    });

    await expect(service.process('evt_1')).resolves.toBeUndefined();

    expect(lastOutcome(update)).toBe('applied');
    expect(workspaceUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          plan: 'free',
          subscriptionStatus: 'canceled',
        }) as Record<string, unknown>,
      }),
    );
  });

  describe('an event only an operator can fix', () => {
    const mystery = subscriptionOf({
      items: {
        data: [
          { current_period_end: PERIOD_END, price: { id: 'price_mystery' } },
        ],
      },
    });
    const stored = { id: 'evt_1', processedAt: null, payload: eventOf() };

    it('fails without retrying when the price is unknown', async () => {
      const { service, update } = build({ stored, subscription: mystery });

      await expect(service.process('evt_1')).rejects.toBeInstanceOf(
        UnrecoverableError,
      );
      expect(update).toHaveBeenCalledWith({
        where: { id: 'evt_1' },
        data: { failure: expect.stringContaining('price_mystery') as string },
      });
    });

    it('keeps retrying when stripe is unreachable', async () => {
      const { service } = build({
        stored,
        retrieveFails: new Error('stripe is down'),
      });

      const failure = await service
        .process('evt_1')
        .catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(Error);
      expect(failure).not.toBeInstanceOf(UnrecoverableError);
    });

    it('keeps retrying a price the catalog learns when it refreshes', async () => {
      const listPrices = jest
        .fn()
        .mockResolvedValueOnce([
          {
            id: 'price_indie_month',
            lookup_key: 'asobeast_indie_month',
            currency: 'usd',
            unit_amount: 1_000,
            recurring: { interval: 'month' },
          },
        ])
        .mockResolvedValue([
          {
            id: 'price_indie_month',
            lookup_key: 'asobeast_indie_month',
            currency: 'usd',
            unit_amount: 1_000,
            recurring: { interval: 'month' },
          },
          {
            id: 'price_mystery',
            lookup_key: 'asobeast_ultimate_month',
            currency: 'usd',
            unit_amount: 9_900,
            recurring: { interval: 'month' },
          },
        ]);
      const catalog = new PriceCatalog(
        { get: () => undefined } as unknown as ConfigService<Env, true>,
        { enabled: true, listPrices } as unknown as StripeService,
      );
      await catalog.refresh();
      const { service } = build({ stored, subscription: mystery, catalog });

      const failure = await service
        .process('evt_1')
        .catch((error: unknown) => error);

      expect(failure).not.toBeInstanceOf(UnrecoverableError);
      expect(catalog.find('price_mystery')?.plan).toBe('ultimate');
    });

    it('keeps retrying while the price catalog has not been resolved yet', async () => {
      const { service } = build({ stored, emptyCatalog: true });

      const failure = await service
        .process('evt_1')
        .catch((error: unknown) => error);

      expect(failure).not.toBeInstanceOf(UnrecoverableError);
    });
  });

  describe('a replay an operator asks for', () => {
    const failed = {
      id: 'evt_1',
      workspaceId: WORKSPACE,
      processedAt: null,
      outcome: null,
      failure: 'price_mystery',
      payload: eventOf(),
    };

    it('clears the settlement and queues the event under a fresh job', async () => {
      const { service, update, enqueue } = build({ stored: failed });

      await service.replay('evt_1', WORKSPACE);

      expect(update).toHaveBeenCalledWith({
        where: { id: 'evt_1' },
        data: { processedAt: null, outcome: null, failure: null },
      });
      expect(enqueue).toHaveBeenCalledWith(
        'evt_1',
        expect.stringMatching(/^replay-\d+$/),
      );
    });

    it('replays an event that names the workspace only through its customer', async () => {
      const { service, enqueue } = build({
        stored: {
          ...failed,
          workspaceId: null,
          payload: eventOf({
            type: 'invoice.paid',
            data: { object: { id: 'in_1', customer: 'cus_1' } },
          } as unknown as Partial<Stripe.Event>),
        },
        workspace: { id: WORKSPACE, billingCustomerId: 'cus_1' },
      });

      await service.replay('evt_1', WORKSPACE);

      expect(enqueue).toHaveBeenCalled();
    });

    it('puts the failure back when the replay cannot be queued', async () => {
      const { service, update, enqueue } = build({ stored: failed });
      enqueue.mockRejectedValue(new Error('redis is gone'));

      await expect(service.replay('evt_1', WORKSPACE)).rejects.toThrow(
        'redis is gone',
      );

      expect(update).toHaveBeenLastCalledWith({
        where: { id: 'evt_1' },
        data: { processedAt: null, outcome: null, failure: 'price_mystery' },
      });
    });

    it('refuses to replay an event that names another workspace', async () => {
      const { service, update, enqueue } = build({
        stored: { ...failed, workspaceId: 'ws_other' },
        workspace: { id: WORKSPACE, billingCustomerId: 'cus_1' },
      });

      await expect(service.replay('evt_1', WORKSPACE)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(update).not.toHaveBeenCalled();
      expect(enqueue).not.toHaveBeenCalled();
    });

    it('refuses an event nobody stored', async () => {
      const { service, enqueue } = build({ stored: null });

      await expect(service.replay('evt_1', WORKSPACE)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(enqueue).not.toHaveBeenCalled();
    });
  });
});
