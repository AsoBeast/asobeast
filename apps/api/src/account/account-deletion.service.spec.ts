import { ConflictException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { User } from '@prisma/client';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { Env } from '../config/env';
import { StripeService } from '../billing/stripe.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AccountDeletionService,
  OPERATOR_WORKSPACE_DELETION_REFUSED,
} from './account-deletion.service';
import type { WorkspaceDepartures } from './workspace-departures';

const NOW = new Date('2026-09-22T05:00:00.000Z');
const OPERATOR_WORKSPACE = 'ws_default';
const WITHDRAWN = {
  deletionRequestedAt: null,
  deletionRequestedBy: null,
  deletionDueAt: null,
  deletionStoppedSubscriptionId: null,
  deletionReason: null,
  deletionStage: null,
  deletionPlan: null,
  erasureClaimedAt: null,
};
const DELETE = { confirm: 'DELETE' };
const ACTOR = { email: 'owner@example.com' } as User;
const MISSING = Object.assign(new Error('No such subscription'), {
  code: 'resource_missing',
  statusCode: 404,
});

describe('AccountDeletionService', () => {
  const prisma = {
    workspace: {
      findMany: jest.fn(),
      updateMany: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    billingEvent: { updateMany: jest.fn() },
    user: { count: jest.fn() },
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn(),
    withTransaction: jest.fn(),
  };
  const stripe = {
    enabled: true,
    deleteCustomer: jest.fn(),
    cancelAtPeriodEnd: jest.fn(),
    keepRenewing: jest.fn(),
    releaseSchedule: jest.fn(),
    retrieveSubscription: jest.fn(),
  };
  const scope = { workspaceId: 'ws_due' };
  const departures = {
    standing: jest.fn(),
    record: jest.fn(),
  };

  const service = new AccountDeletionService(
    prisma as unknown as PrismaService,
    { require: () => scope.workspaceId } as unknown as WorkspaceContext,
    {
      becauseThisWorkIsNotOwnedByOneWorkspace: <T>(
        _justification: string,
        work: () => Promise<T>,
      ) => work(),
    } as unknown as CrossTenantAccess,
    stripe as unknown as StripeService,
    { get: () => 7 } as unknown as ConfigService<Env, true>,
    departures as unknown as WorkspaceDepartures,
  );

  const claims = (billingCustomerId: string | null) => {
    prisma.workspace.updateMany.mockResolvedValue({ count: 1 });
    prisma.workspace.findUniqueOrThrow.mockResolvedValue({ billingCustomerId });
    prisma.$queryRaw.mockResolvedValue([{ billingCustomerId }]);
  };

  beforeEach(() => {
    jest.clearAllMocks();
    scope.workspaceId = 'ws_due';
    prisma.user.count.mockResolvedValue(0);
    stripe.enabled = true;
    stripe.deleteCustomer.mockResolvedValue(undefined);
    prisma.workspace.findMany.mockResolvedValue([{ id: 'ws_due' }]);
    prisma.workspace.update.mockResolvedValue({});
    prisma.workspace.findUniqueOrThrow.mockResolvedValue({
      subscriptionId: null,
    });
    prisma.workspace.delete.mockResolvedValue({});
    prisma.billingEvent.updateMany.mockResolvedValue({ count: 0 });
    departures.standing.mockResolvedValue({ stage: 'paying', plan: 'indie' });
    departures.record.mockResolvedValue(undefined);
    prisma.withTransaction.mockImplementation(
      (work: (tx: typeof prisma) => Promise<unknown>) => work(prisma),
    );
  });

  describe('eraseDue', () => {
    it('records the departure inside the erasing transaction, before the delete', async () => {
      claims(null);
      const before = Date.now();

      await service.eraseDue(NOW);

      const [tx, workspaceId, erasedAt] = departures.record.mock.calls[0] as [
        unknown,
        string,
        Date,
      ];
      expect(tx).toBe(prisma);
      expect(workspaceId).toBe('ws_due');
      expect(erasedAt.getTime()).toBeGreaterThanOrEqual(before);
      expect(departures.record.mock.invocationCallOrder[0]).toBeLessThan(
        prisma.workspace.delete.mock.invocationCallOrder[0],
      );
    });

    it('deletes the stripe customer before erasing the workspace', async () => {
      claims('cus_1');

      await expect(service.eraseDue(NOW)).resolves.toEqual(['ws_due']);

      expect(stripe.deleteCustomer).toHaveBeenCalledWith('cus_1');
      expect(stripe.deleteCustomer.mock.invocationCallOrder[0]).toBeLessThan(
        prisma.workspace.delete.mock.invocationCallOrder[0],
      );
    });

    it('claims the workspace before stripe and holds no transaction while stripe answers', async () => {
      claims('cus_1');

      await service.eraseDue(NOW);

      expect(prisma.workspace.updateMany).toHaveBeenCalledWith({
        where: { id: 'ws_due', deletionDueAt: { lte: NOW } },
        data: { erasureClaimedAt: NOW },
      });
      const stripeCall = stripe.deleteCustomer.mock.invocationCallOrder[0];
      expect(stripeCall).toBeGreaterThan(
        prisma.workspace.updateMany.mock.invocationCallOrder[0],
      );
      expect(stripeCall).toBeLessThan(
        prisma.withTransaction.mock.invocationCallOrder[0],
      );
    });

    it('keeps the workspace and releases its claim when stripe cannot delete its customer', async () => {
      const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      claims('cus_1');
      stripe.deleteCustomer.mockRejectedValue(new Error('stripe is down'));

      await expect(service.eraseDue(NOW)).resolves.toEqual([]);

      expect(prisma.workspace.delete).not.toHaveBeenCalled();
      expect(prisma.billingEvent.updateMany).not.toHaveBeenCalled();
      expect(prisma.workspace.update).toHaveBeenCalledWith({
        where: { id: 'ws_due' },
        data: { erasureClaimedAt: null },
      });
      expect(error).toHaveBeenCalledWith(
        expect.stringMatching(/ws_due .*cus_1/),
        expect.objectContaining({ message: 'stripe is down' }),
      );
      error.mockRestore();
    });

    it('keeps the claim and the workspace when it took a new stripe customer mid erasure', async () => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      claims('cus_1');
      prisma.$queryRaw.mockResolvedValue([{ billingCustomerId: 'cus_2' }]);

      await expect(service.eraseDue(NOW)).resolves.toEqual([]);

      expect(prisma.workspace.delete).not.toHaveBeenCalled();
      expect(prisma.workspace.update).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledWith(
        expect.stringMatching(/ws_due .*cus_2/),
      );
      warn.mockRestore();
    });

    it('erases a workspace with no billing without asking stripe', async () => {
      claims(null);

      await expect(service.eraseDue(NOW)).resolves.toEqual(['ws_due']);

      expect(stripe.deleteCustomer).not.toHaveBeenCalled();
      expect(prisma.workspace.delete).toHaveBeenCalled();
    });

    it('erases without asking stripe when billing is not configured', async () => {
      stripe.enabled = false;
      claims('cus_1');

      await expect(service.eraseDue(NOW)).resolves.toEqual(['ws_due']);

      expect(stripe.deleteCustomer).not.toHaveBeenCalled();
      expect(prisma.workspace.delete).toHaveBeenCalled();
    });

    it('leaves stripe alone when the deletion was cancelled after the due list was read', async () => {
      prisma.workspace.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.eraseDue(NOW)).resolves.toEqual([]);

      expect(stripe.deleteCustomer).not.toHaveBeenCalled();
      expect(prisma.workspace.delete).not.toHaveBeenCalled();
    });
  });

  describe('the workspace that holds the platform operator', () => {
    beforeEach(() => {
      scope.workspaceId = OPERATOR_WORKSPACE;
      prisma.workspace.findMany.mockResolvedValue([{ id: OPERATOR_WORKSPACE }]);
    });

    it('refuses a deletion request while accounts exist outside it', async () => {
      prisma.user.count.mockResolvedValue(2);

      await expect(service.request(ACTOR, DELETE, NOW)).rejects.toThrow(
        new ConflictException(OPERATOR_WORKSPACE_DELETION_REFUSED),
      );

      expect(prisma.user.count).toHaveBeenCalledWith({
        where: { workspaceId: { not: OPERATOR_WORKSPACE } },
      });
      expect(prisma.workspace.update).not.toHaveBeenCalled();
    });

    it('accepts a deletion request when it holds every account', async () => {
      prisma.user.count.mockResolvedValue(0);

      await expect(service.request(ACTOR, DELETE, NOW)).resolves.toMatchObject({
        scheduled: true,
      });
    });

    it('never counts accounts for an ordinary workspace', async () => {
      scope.workspaceId = 'ws_tenant';
      prisma.user.count.mockResolvedValue(5);

      await expect(service.request(ACTOR, DELETE, NOW)).resolves.toMatchObject({
        scheduled: true,
      });

      expect(prisma.user.count).not.toHaveBeenCalled();
    });

    it('restores the renewal it stopped before it withdraws a due deletion', async () => {
      scope.workspaceId = OPERATOR_WORKSPACE;
      prisma.workspace.findMany.mockResolvedValue([{ id: OPERATOR_WORKSPACE }]);
      prisma.user.count.mockResolvedValue(1);
      prisma.workspace.findUniqueOrThrow.mockResolvedValue({
        deletionRequestedAt: NOW,
        deletionStoppedSubscriptionId: 'sub_live',
        erasureClaimedAt: null,
      });
      stripe.retrieveSubscription.mockResolvedValue({
        status: 'active',
        cancel_at_period_end: true,
      });
      stripe.keepRenewing.mockResolvedValue({});

      await service.eraseDue(NOW);

      expect(stripe.keepRenewing).toHaveBeenCalledWith('sub_live', NOW);
      expect(stripe.keepRenewing.mock.invocationCallOrder[0]).toBeLessThan(
        prisma.workspace.update.mock.invocationCallOrder[0],
      );
    });

    it('cancels a due deletion without claiming it or asking stripe while accounts exist', async () => {
      const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      prisma.user.count.mockResolvedValue(3);

      await expect(service.eraseDue(NOW)).resolves.toEqual([]);

      expect(prisma.workspace.updateMany).not.toHaveBeenCalled();
      expect(stripe.deleteCustomer).not.toHaveBeenCalled();
      expect(prisma.workspace.delete).not.toHaveBeenCalled();
      expect(prisma.workspace.update).toHaveBeenCalledWith({
        where: { id: OPERATOR_WORKSPACE },
        data: WITHDRAWN,
      });
      expect(error).toHaveBeenCalledWith(
        expect.stringMatching(/ws_default .*platform operator/),
      );
      error.mockRestore();
    });

    it('locks registration before it recounts accounts and deletes', async () => {
      claims(null);

      await expect(service.eraseDue(NOW)).resolves.toEqual([
        OPERATOR_WORKSPACE,
      ]);

      const lock = prisma.$executeRaw.mock.invocationCallOrder[0];
      expect(lock).toBeLessThan(prisma.user.count.mock.invocationCallOrder[1]);
      expect(lock).toBeLessThan(
        prisma.workspace.delete.mock.invocationCallOrder[0],
      );
    });

    it('keeps the workspace when an account registered while erasure was under way', async () => {
      const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      claims(null);
      prisma.user.count.mockResolvedValueOnce(0).mockResolvedValueOnce(1);

      await expect(service.eraseDue(NOW)).resolves.toEqual([]);

      expect(prisma.workspace.delete).not.toHaveBeenCalled();
      expect(prisma.billingEvent.updateMany).not.toHaveBeenCalled();
      expect(prisma.workspace.update).toHaveBeenCalledWith({
        where: { id: OPERATOR_WORKSPACE },
        data: WITHDRAWN,
      });
      error.mockRestore();
    });

    it('names the stripe customer it already deleted when the recount keeps the workspace', async () => {
      const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      claims('cus_1');
      prisma.user.count.mockResolvedValueOnce(0).mockResolvedValueOnce(1);

      await expect(service.eraseDue(NOW)).resolves.toEqual([]);

      expect(stripe.deleteCustomer).toHaveBeenCalledWith('cus_1');
      expect(error).toHaveBeenCalledWith(
        expect.stringMatching(
          /ws_default .*cancelled instead of erased.*stripe customer cus_1 was already deleted/,
        ),
      );
      error.mockRestore();
      warn.mockRestore();
    });

    it('does not claim a stripe deletion that billing never made', async () => {
      const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      stripe.enabled = false;
      claims('cus_1');
      prisma.user.count.mockResolvedValueOnce(0).mockResolvedValueOnce(1);

      await expect(service.eraseDue(NOW)).resolves.toEqual([]);

      expect(error).toHaveBeenCalledWith(
        expect.not.stringContaining('stripe customer'),
      );
      error.mockRestore();
    });

    it('erases it after the other due workspaces, whose accounts go with them', async () => {
      claims(null);
      prisma.workspace.findMany.mockResolvedValue([
        { id: OPERATOR_WORKSPACE },
        { id: 'ws_tenant' },
      ]);
      let accountsOutside = 1;
      prisma.user.count.mockImplementation(() =>
        Promise.resolve(accountsOutside),
      );
      prisma.workspace.delete.mockImplementation(
        ({ where }: { where: { id: string } }) => {
          if (where.id === 'ws_tenant') accountsOutside = 0;
          return Promise.resolve({});
        },
      );

      await expect(service.eraseDue(NOW)).resolves.toEqual([
        'ws_tenant',
        OPERATOR_WORKSPACE,
      ]);
    });
  });

  describe('an ordinary workspace', () => {
    it('is erased without taking the registration lock', async () => {
      claims(null);

      await expect(service.eraseDue(NOW)).resolves.toEqual(['ws_due']);

      expect(prisma.$executeRaw).not.toHaveBeenCalled();
      expect(prisma.user.count).not.toHaveBeenCalled();
    });
  });

  describe('the standing a deletion request keeps', () => {
    beforeEach(() => {
      scope.workspaceId = 'ws_tenant';
    });

    it('stores the stage, the plan and the reason from before the renewal stops', async () => {
      prisma.workspace.findUniqueOrThrow.mockResolvedValue({
        subscriptionId: 'sub_live',
      });
      stripe.retrieveSubscription.mockResolvedValue({
        id: 'sub_live',
        status: 'trialing',
        cancel_at_period_end: false,
        cancel_at: null,
        schedule: null,
      });
      stripe.cancelAtPeriodEnd.mockResolvedValue({});
      departures.standing.mockResolvedValue({
        stage: 'trialing',
        plan: 'indie',
      });

      await service.request(
        ACTOR,
        { confirm: 'DELETE', reason: 'too-expensive' },
        NOW,
      );

      expect(departures.standing.mock.invocationCallOrder[0]).toBeLessThan(
        stripe.cancelAtPeriodEnd.mock.invocationCallOrder[0],
      );
      expect(prisma.workspace.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            deletionReason: 'too-expensive',
            deletionStage: 'trialing',
            deletionPlan: 'indie',
          }) as Record<string, unknown>,
        }),
      );
    });

    it('stores no reason when none was given', async () => {
      await service.request(ACTOR, DELETE, NOW);

      expect(prisma.workspace.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            deletionReason: null,
          }) as Record<string, unknown>,
        }),
      );
    });
  });

  describe('a deletion request and the next charge', () => {
    const holding = (subscriptionId: string | null) =>
      prisma.workspace.findUniqueOrThrow.mockResolvedValue({ subscriptionId });

    const live = (over: Record<string, unknown> = {}) =>
      stripe.retrieveSubscription.mockResolvedValue({
        id: 'sub_live',
        status: 'active',
        cancel_at_period_end: false,
        cancel_at: null,
        schedule: null,
        ...over,
      });

    beforeEach(() => {
      scope.workspaceId = 'ws_tenant';
      stripe.cancelAtPeriodEnd.mockResolvedValue({});
      stripe.releaseSchedule.mockResolvedValue({});
      holding('sub_live');
      live();
    });

    it.each(['active', 'trialing', 'past_due'])(
      'stops a %s subscription renewing before it writes the schedule',
      async (status) => {
        live({ status });

        await service.request(ACTOR, DELETE, NOW);

        expect(stripe.cancelAtPeriodEnd).toHaveBeenCalledWith('sub_live', NOW);
        expect(
          stripe.cancelAtPeriodEnd.mock.invocationCallOrder[0],
        ).toBeLessThan(prisma.workspace.update.mock.invocationCallOrder[0]);
        expect(prisma.workspace.update).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              deletionStoppedSubscriptionId: 'sub_live',
            }) as Record<string, unknown>,
          }),
        );
      },
    );

    it('releases a scheduled plan change first, because stripe refuses otherwise', async () => {
      live({ schedule: 'sub_sched_1' });

      await service.request(ACTOR, DELETE, NOW);

      expect(stripe.releaseSchedule).toHaveBeenCalledWith('sub_sched_1');
      expect(stripe.releaseSchedule.mock.invocationCallOrder[0]).toBeLessThan(
        stripe.cancelAtPeriodEnd.mock.invocationCallOrder[0],
      );
    });

    it.each([
      ['cancel_at_period_end', { cancel_at_period_end: true }],
      ['cancel_at', { cancel_at: 1_900_000_000 }],
    ])(
      'does not claim a subscription the owner already cancelled with %s',
      async (_field, over) => {
        live(over);

        await service.request(ACTOR, DELETE, NOW);

        expect(stripe.cancelAtPeriodEnd).not.toHaveBeenCalled();
        expect(prisma.workspace.update).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.not.objectContaining({
              deletionStoppedSubscriptionId: 'sub_live',
            }) as Record<string, unknown>,
          }),
        );
      },
    );

    it.each(['canceled', 'incomplete', 'incomplete_expired', 'unpaid'])(
      'leaves a %s subscription alone',
      async (status) => {
        live({ status });

        await service.request(ACTOR, DELETE, NOW);

        expect(stripe.cancelAtPeriodEnd).not.toHaveBeenCalled();
        expect(prisma.workspace.update).toHaveBeenCalled();
      },
    );

    it('asks stripe nothing without a subscription', async () => {
      holding(null);

      await service.request(ACTOR, DELETE, NOW);

      expect(stripe.retrieveSubscription).not.toHaveBeenCalled();
    });

    it('asks stripe nothing when billing is not configured', async () => {
      stripe.enabled = false;

      await service.request(ACTOR, DELETE, NOW);

      expect(stripe.retrieveSubscription).not.toHaveBeenCalled();
      expect(prisma.workspace.update).toHaveBeenCalled();
    });

    it('writes no schedule when stripe cannot stop the renewal', async () => {
      stripe.cancelAtPeriodEnd.mockRejectedValue(new Error('stripe is down'));

      await expect(service.request(ACTOR, DELETE, NOW)).rejects.toThrow(
        'stripe is down',
      );
      expect(prisma.workspace.update).not.toHaveBeenCalled();
    });

    it('renews again when the schedule cannot be written', async () => {
      stripe.keepRenewing.mockResolvedValue({});
      stripe.cancelAtPeriodEnd.mockImplementation(() => {
        live({ cancel_at_period_end: true });
        return Promise.resolve({});
      });
      prisma.workspace.update.mockRejectedValueOnce(new Error('db is down'));

      await expect(service.request(ACTOR, DELETE, NOW)).rejects.toThrow(
        'db is down',
      );
      expect(stripe.keepRenewing).toHaveBeenCalledWith('sub_live', NOW);
    });

    it('answers the write failure even when the renewal cannot be restored', async () => {
      stripe.keepRenewing.mockRejectedValue(new Error('stripe is down'));
      stripe.cancelAtPeriodEnd.mockImplementation(() => {
        live({ cancel_at_period_end: true });
        return Promise.resolve({});
      });
      prisma.workspace.update.mockRejectedValueOnce(new Error('db is down'));

      await expect(service.request(ACTOR, DELETE, NOW)).rejects.toThrow(
        'db is down',
      );
    });

    it('schedules the deletion when stripe no longer holds the subscription', async () => {
      stripe.retrieveSubscription.mockRejectedValue(MISSING);

      await service.request(ACTOR, DELETE, NOW);

      expect(prisma.workspace.update).toHaveBeenCalled();
    });

    describe('when the owner cancels the deletion', () => {
      const scheduled = (over: Record<string, unknown> = {}) =>
        prisma.workspace.findUniqueOrThrow.mockResolvedValue({
          deletionRequestedAt: NOW,
          deletionStoppedSubscriptionId: 'sub_live',
          erasureClaimedAt: null,
          deletionRequestedBy: null,
          deletionDueAt: null,
          ...over,
        });

      beforeEach(() => {
        prisma.workspace.updateMany.mockResolvedValue({ count: 1 });
        stripe.keepRenewing.mockResolvedValue({});
        scheduled();
        live({ cancel_at_period_end: true });
      });

      it('renews again before it clears the schedule', async () => {
        await service.cancel();

        expect(stripe.keepRenewing).toHaveBeenCalledWith('sub_live', NOW);
        expect(stripe.keepRenewing.mock.invocationCallOrder[0]).toBeLessThan(
          prisma.workspace.updateMany.mock.invocationCallOrder[0],
        );
        expect(prisma.workspace.updateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              deletionStoppedSubscriptionId: null,
            }) as Record<string, unknown>,
          }),
        );
      });

      it('leaves alone a subscription the deletion did not stop', async () => {
        scheduled({ deletionStoppedSubscriptionId: null });

        await service.cancel();

        expect(stripe.retrieveSubscription).not.toHaveBeenCalled();
        expect(stripe.keepRenewing).not.toHaveBeenCalled();
      });

      it('writes nothing when the subscription no longer ends with its period', async () => {
        live({ cancel_at_period_end: false });

        await service.cancel();

        expect(stripe.keepRenewing).not.toHaveBeenCalled();
      });

      it('clears the schedule of a subscription that ended during the wait', async () => {
        live({ status: 'canceled', cancel_at_period_end: true });

        await expect(service.cancel()).resolves.toBeDefined();

        expect(stripe.keepRenewing).not.toHaveBeenCalled();
      });

      it('clears the schedule when stripe no longer holds the subscription', async () => {
        stripe.retrieveSubscription.mockRejectedValue(MISSING);

        await expect(service.cancel()).resolves.toBeDefined();

        expect(stripe.keepRenewing).not.toHaveBeenCalled();
      });

      it('keeps the schedule when stripe cannot renew it', async () => {
        stripe.keepRenewing.mockRejectedValue(new Error('stripe is down'));

        await expect(service.cancel()).rejects.toThrow('stripe is down');
        expect(prisma.workspace.updateMany).not.toHaveBeenCalled();
      });

      it('asks stripe nothing once erasure has claimed the workspace', async () => {
        scheduled({ erasureClaimedAt: NOW });

        await expect(service.cancel()).rejects.toBeInstanceOf(
          ConflictException,
        );
        expect(stripe.keepRenewing).not.toHaveBeenCalled();
      });
    });
  });

  describe('cancel', () => {
    it('clears a scheduled deletion that erasure has not claimed', async () => {
      prisma.workspace.updateMany.mockResolvedValue({ count: 1 });
      prisma.workspace.findUniqueOrThrow.mockResolvedValue({
        deletionRequestedAt: null,
        deletionRequestedBy: null,
        deletionDueAt: null,
      });

      await expect(service.cancel()).resolves.toMatchObject({
        scheduled: false,
      });
      expect(prisma.workspace.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'ws_due', erasureClaimedAt: null },
        }),
      );
    });

    it('refuses once erasure has claimed the workspace', async () => {
      prisma.workspace.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.cancel()).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
