import { Logger } from '@nestjs/common';
import type Stripe from 'stripe';
import type { PriceCatalog } from './price-catalog';
import { ScheduledPlans } from './scheduled-plan';
import type { StripeService } from './stripe.service';

const NOW = new Date('2026-12-30T12:00:00.000Z');
const NOW_SECONDS = NOW.getTime() / 1000;

const PLANS: Record<string, { plan: 'indie' | 'ultimate' }> = {
  price_indie: { plan: 'indie' },
  price_ultimate: { plan: 'ultimate' },
};

const phase = (startDate: number, price: string | { id: string }) => ({
  start_date: startDate,
  items: [{ price }],
});

const subscriptionWith = (schedule: string | { id: string } | null) =>
  ({ id: 'sub_1', schedule }) as unknown as Stripe.Subscription;

const plansReading = (answer: ReturnType<typeof phase>[] | Error) => {
  const retrieveSchedule = jest.fn(() =>
    answer instanceof Error
      ? Promise.reject(answer)
      : Promise.resolve({ phases: answer }),
  );
  return {
    retrieveSchedule,
    plans: new ScheduledPlans(
      { retrieveSchedule } as unknown as StripeService,
      { find: (id: string) => PLANS[id] ?? null } as unknown as PriceCatalog,
    ),
  };
};

const DOWNGRADE = [
  phase(NOW_SECONDS - 100, 'price_ultimate'),
  phase(NOW_SECONDS + 100, 'price_indie'),
];

describe('ScheduledPlans', () => {
  it.each([
    ['its id', 'sub_sched_1'],
    ['the expanded object', { id: 'sub_sched_1' }],
  ])('reads a schedule named by %s', async (_name, schedule) => {
    const { plans, retrieveSchedule } = plansReading(DOWNGRADE);

    await expect(
      plans.changeFor({ pendingPlan: null }, subscriptionWith(schedule), NOW),
    ).resolves.toEqual({ pendingPlan: 'indie', downgradeWarnedAt: null });
    expect(retrieveSchedule).toHaveBeenCalledWith('sub_sched_1');
  });

  it('changes nothing while the recorded plan is still the scheduled one', async () => {
    const { plans } = plansReading(DOWNGRADE);

    await expect(
      plans.changeFor(
        { pendingPlan: 'indie' },
        subscriptionWith('sub_sched_1'),
        NOW,
      ),
    ).resolves.toBeNull();
  });

  it('forgets the recorded plan once the last phase began', async () => {
    const { plans } = plansReading([
      phase(NOW_SECONDS - 100, 'price_ultimate'),
      phase(NOW_SECONDS, 'price_indie'),
    ]);

    await expect(
      plans.changeFor(
        { pendingPlan: 'indie' },
        subscriptionWith('sub_sched_1'),
        NOW,
      ),
    ).resolves.toEqual({ pendingPlan: null, downgradeWarnedAt: null });
  });

  it('forgets the recorded plan of a released schedule without asking Stripe', async () => {
    const { plans, retrieveSchedule } = plansReading(DOWNGRADE);

    await expect(
      plans.changeFor({ pendingPlan: 'indie' }, subscriptionWith(null), NOW),
    ).resolves.toEqual({ pendingPlan: null, downgradeWarnedAt: null });
    expect(retrieveSchedule).not.toHaveBeenCalled();
  });

  it('has nothing to change for a subscription that never had a schedule', async () => {
    const { plans } = plansReading(DOWNGRADE);

    await expect(
      plans.changeFor({ pendingPlan: null }, subscriptionWith(null), NOW),
    ).resolves.toBeNull();
  });

  it('keeps what is recorded and says so when Stripe cannot answer', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const refused = new Error('stripe is away');
    const { plans } = plansReading(refused);

    await expect(
      plans.changeFor(
        { pendingPlan: 'indie' },
        subscriptionWith('sub_sched_1'),
        NOW,
      ),
    ).resolves.toBeNull();
    expect(warn).toHaveBeenCalledWith(
      'could not read stripe schedule sub_sched_1',
      refused,
    );
    warn.mockRestore();
  });
});
