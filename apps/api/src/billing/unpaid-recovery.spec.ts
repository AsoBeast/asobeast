import { Logger } from '@nestjs/common';
import type Stripe from 'stripe';
import { VOIDING_METADATA_KEY, type StripeService } from './stripe.service';
import { UnpaidRecovery } from './unpaid-recovery';

const subscriptionOf = (
  status: Stripe.Subscription.Status,
  over: Partial<Stripe.Subscription> = {},
) =>
  ({
    id: 'sub_1',
    status,
    pause_collection: null,
    ...over,
  }) as Stripe.Subscription;

const invoiceOf = (over: Partial<Stripe.Invoice>) =>
  ({
    id: 'in_1',
    status: 'draft',
    billing_reason: 'subscription_cycle',
    amount_paid: 0,
    attempted: false,
    auto_advance: false,
    created: 2_000,
    starting_balance: 0,
    status_transitions: { paid_at: null },
    ...over,
  }) as Stripe.Invoice;

const DRAFT = invoiceOf({ id: 'in_draft' });
const paidAt = (paid_at: number) =>
  invoiceOf({
    id: 'in_paid',
    status: 'paid',
    amount_paid: 1000,
    created: 1_000,
    status_transitions: { paid_at } as Stripe.Invoice.StatusTransitions,
  });
const PAID = paidAt(3_000);
const OWED = invoiceOf({ id: 'in_owed', status: 'open', attempted: true });
const TRIAL = invoiceOf({ id: 'in_trial', status: 'paid' });

describe('UnpaidRecovery', () => {
  const build = (invoices: Stripe.Invoice[]) => {
    const stripe = {
      listInvoices: jest.fn().mockResolvedValue(invoices),
      voidLeftBehind: jest.fn().mockResolvedValue(undefined),
      retrieveSubscription: jest
        .fn()
        .mockResolvedValue(subscriptionOf('active')),
    };
    const recovery = new UnpaidRecovery(stripe as unknown as StripeService);
    return { recovery, ...stripe };
  };

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockReturnValue();
  });
  afterEach(() => jest.restoreAllMocks());

  it('voids what was never collected once the invoice before it is paid', async () => {
    const later = invoiceOf({ id: 'in_later' });
    const { recovery, voidLeftBehind } = build([later, DRAFT, PAID, TRIAL]);

    await expect(
      recovery.settled(subscriptionOf('unpaid')),
    ).resolves.toMatchObject({ status: 'active' });
    expect(voidLeftBehind.mock.calls).toEqual([[later], [DRAFT]]);
  });

  it('finishes a recovery that stopped between issuing and voiding', async () => {
    const issued = invoiceOf({
      id: 'in_issued',
      status: 'open',
      metadata: { [VOIDING_METADATA_KEY]: 'true' },
    });
    const { recovery, voidLeftBehind } = build([issued, PAID]);

    await recovery.settled(subscriptionOf('unpaid'));

    expect(voidLeftBehind.mock.calls).toEqual([[issued]]);
  });

  it.each([
    ['the charge is still owed', [DRAFT, OWED, TRIAL]],
    ['only the trial was settled', [DRAFT, TRIAL]],
    ['nothing was left behind', [PAID]],
    ['a newer charge was tried and is owed', [OWED, PAID]],
    ['an older charge is still owed', [DRAFT, PAID, OWED]],
    [
      'an operator collects the draft',
      [invoiceOf({ id: 'in_auto', auto_advance: true }), PAID],
    ],
    [
      'an operator issued the draft',
      [invoiceOf({ id: 'in_sent', status: 'open' }), PAID],
    ],
    [
      'only a manual invoice was paid',
      [DRAFT, { ...PAID, billing_reason: 'manual' as const }],
    ],
    [
      'only a manual invoice is a draft',
      [invoiceOf({ id: 'in_extra', billing_reason: 'manual' }), PAID],
    ],
    ['nothing was ever issued', [DRAFT, invoiceOf({ id: 'in_older' })]],
    ['there is no invoice at all', []],
    [
      'only an earlier period was paid',
      [DRAFT, invoiceOf({ id: 'in_forgiven', status: 'void' }), paidAt(1_500)],
    ],
  ])('leaves the subscription alone while %s', async (_, invoices) => {
    const { recovery, voidLeftBehind, retrieveSubscription } = build(invoices);
    const subscription = subscriptionOf('unpaid');

    await expect(recovery.settled(subscription)).resolves.toBe(subscription);
    expect(voidLeftBehind).not.toHaveBeenCalled();
    expect(retrieveSubscription).not.toHaveBeenCalled();
  });

  it.each(['active', 'past_due', 'trialing', 'canceled', 'paused'] as const)(
    'reads nothing for a %s subscription',
    async (status) => {
      const { recovery, listInvoices } = build([DRAFT, PAID]);
      const subscription = subscriptionOf(status);

      await expect(recovery.settled(subscription)).resolves.toBe(subscription);
      expect(listInvoices).not.toHaveBeenCalled();
    },
  );

  it.each(['StripeInvalidRequestError', 'StripePermissionError'])(
    'keeps the subscription as it is after a %s',
    async (type) => {
      const error = jest.spyOn(Logger.prototype, 'error').mockReturnValue();
      const { recovery, voidLeftBehind, retrieveSubscription } = build([
        DRAFT,
        PAID,
      ]);
      const refusal = Object.assign(new Error('refused'), { type });
      voidLeftBehind.mockRejectedValue(refusal);
      retrieveSubscription.mockResolvedValue(subscriptionOf('unpaid'));

      await expect(
        recovery.settled(subscriptionOf('unpaid')),
      ).resolves.toMatchObject({ status: 'unpaid' });
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining('sub_1'),
        refusal,
      );
    },
  );

  it('leaves a subscription alone whose collection is paused', async () => {
    const { recovery, listInvoices } = build([DRAFT, PAID]);
    const paused = subscriptionOf('unpaid', {
      pause_collection: { behavior: 'keep_as_draft', resumes_at: null },
    });

    await expect(recovery.settled(paused)).resolves.toBe(paused);
    expect(listInvoices).not.toHaveBeenCalled();
  });

  it('never spends the credit of a customer on a period it does not collect', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockReturnValue();
    const credited = invoiceOf({ id: 'in_later', starting_balance: -500 });
    const { recovery, voidLeftBehind } = build([credited, DRAFT, PAID]);
    const subscription = subscriptionOf('unpaid');

    await expect(recovery.settled(subscription)).resolves.toBe(subscription);

    expect(voidLeftBehind).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('account credit'),
    );
  });

  it('names a customer who paid and was left behind by a refusal', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockReturnValue();
    const next = invoiceOf({ id: 'in_next', created: 5_000 });
    const { recovery, voidLeftBehind } = build([next, DRAFT, PAID]);

    await recovery.settled(subscriptionOf('unpaid'));

    expect(voidLeftBehind).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('was paid but stays unpaid'),
      undefined,
    );
  });

  it('takes the work of another process that was faster', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockReturnValue();
    const { recovery, voidLeftBehind } = build([DRAFT, PAID]);
    voidLeftBehind.mockRejectedValue(
      Object.assign(new Error('already void'), {
        type: 'StripeInvalidRequestError',
      }),
    );

    await expect(
      recovery.settled(subscriptionOf('unpaid')),
    ).resolves.toMatchObject({ status: 'active' });
    expect(error).not.toHaveBeenCalled();
  });

  it('lets the event be tried again when stripe does not answer', async () => {
    const { recovery, voidLeftBehind } = build([DRAFT, PAID]);
    voidLeftBehind.mockRejectedValue(
      Object.assign(new Error('timeout'), { type: 'StripeConnectionError' }),
    );

    await expect(recovery.settled(subscriptionOf('unpaid'))).rejects.toThrow(
      'timeout',
    );
  });
});
