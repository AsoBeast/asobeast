import { EventEmitter } from 'node:events';
import { ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { PLAN_LIMITS } from '@asobeast/shared';
import type { Env } from '../../config/env';
import { AbuseMonitor } from '../abuse/abuse-monitor.service';
import type { AccountUser, AuthCredential } from '../auth.types';
import { SkipWorkspaceBudget } from './rate-class';
import { RateLimitExceededError } from './rate-limit.errors';
import { RateLimitGuard } from './rate-limit.guard';
import { RequestRateLimiter } from './request-rate.limiter';

const USER = {
  id: 'user_ada',
  workspaceId: 'ws_acme',
  workspace: { plan: 'indie', trialEndsAt: null, planExpiresAt: null },
} as unknown as AccountUser;

const REFUSAL = new RateLimitExceededError({
  window: 'minute',
  rateClass: 'write',
  plan: 'indie',
  limit: PLAN_LIMITS.indie.apiWritesPerMinute as number,
  resetSeconds: 12,
  upgradeTo: 'ultimate',
});

const NO_FREE_SLOT = new RateLimitExceededError({
  ...REFUSAL.detail,
  window: 'concurrent',
});

class FakeResponse extends EventEmitter {
  readonly headers: Record<string, string> = {};
  closed = false;

  leave(): void {
    this.closed = true;
    this.emit('close');
  }

  setHeader(name: string, value: string): void {
    this.headers[name] = value;
  }
}

@SkipWorkspaceBudget()
class Routes {
  @SkipWorkspaceBudget()
  billing(this: void): void {}

  plain(this: void): void {}
}

function contextFor(
  res: FakeResponse,
  handler: () => void = Routes.prototype.plain,
  credential: AuthCredential = 'session',
): ExecutionContext {
  return {
    getType: () => 'http',
    switchToHttp: () => ({
      getRequest: () => ({
        user: USER,
        credential,
        method: 'POST',
        path: '/apps',
      }),
      getResponse: () => res,
    }),
    getHandler: () => handler,
    getClass: () => Routes,
  } as unknown as ExecutionContext;
}

describe('RateLimitGuard', () => {
  const acquire = jest.fn();
  const consume = jest.fn();
  const recordRefusal = jest.fn();

  const guard = new RateLimitGuard(
    new Reflector(),
    { acquire, consume } as unknown as RequestRateLimiter,
    { get: () => true } as unknown as ConfigService<Env, true>,
    { recordRefusal } as unknown as AbuseMonitor,
  );

  beforeEach(() => {
    acquire.mockReset().mockResolvedValue(null);
    consume.mockReset().mockResolvedValue([]);
    recordRefusal.mockReset().mockResolvedValue(undefined);
  });

  it('admits a request that is inside every window', async () => {
    await expect(
      guard.canActivate(contextFor(new FakeResponse())),
    ).resolves.toBe(true);
  });

  it('counts a session on a marked route per person and leaves the day out', async () => {
    await guard.canActivate(
      contextFor(new FakeResponse(), Routes.prototype.billing),
    );

    const scope = {
      workspaceId: 'ws_acme',
      personId: 'user_ada',
      plan: 'indie',
      limits: { ...PLAN_LIMITS.indie, apiRequestsPerDay: null },
    };
    expect(consume).toHaveBeenCalledWith(scope, 'write');
    expect(acquire).toHaveBeenCalledWith(scope, expect.any(AbortSignal));
  });

  it.each([
    ['a token on a marked route', Routes.prototype.billing, 'token'],
    ['a session on any other route', Routes.prototype.plain, 'session'],
  ] as const)(
    'counts %s for the workspace',
    async (_case, handler, credential) => {
      await guard.canActivate(
        contextFor(new FakeResponse(), handler, credential),
      );

      const scope = {
        workspaceId: 'ws_acme',
        plan: 'indie',
        limits: PLAN_LIMITS.indie,
      };
      expect(consume.mock.calls).toStrictEqual([[scope, 'write']]);
      expect(acquire.mock.calls).toStrictEqual([
        [scope, expect.any(AbortSignal)],
      ]);
    },
  );

  it('releases the parallel slot once the response settles', async () => {
    const release = jest.fn().mockResolvedValue(undefined);
    acquire.mockResolvedValue(release);
    const res = new FakeResponse();

    await guard.canActivate(contextFor(res));
    res.emit('finish');
    res.emit('close');

    expect(release).toHaveBeenCalledTimes(1);
  });

  it('gives back a slot that arrives after the client left', async () => {
    const release = jest.fn().mockResolvedValue(undefined);
    const res = new FakeResponse();
    acquire.mockImplementation(() => {
      res.leave();
      return Promise.resolve(release);
    });

    await guard.canActivate(contextFor(res));

    expect(release).toHaveBeenCalledTimes(1);
  });

  it('gives back the slot of a client that left before the guard ran', async () => {
    const release = jest.fn().mockResolvedValue(undefined);
    acquire.mockResolvedValue(release);
    const res = new FakeResponse();
    res.leave();

    await guard.canActivate(contextFor(res));

    expect(release).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the workspace', Routes.prototype.plain],
    ['a person', Routes.prototype.billing],
  ])('records the refusal of %s for abuse review', async (_case, handler) => {
    consume.mockRejectedValue(REFUSAL);

    await expect(
      guard.canActivate(contextFor(new FakeResponse(), handler)),
    ).rejects.toBe(REFUSAL);
    expect(recordRefusal).toHaveBeenCalledWith({
      workspaceId: 'ws_acme',
      method: 'POST',
      route: '/apps',
      rateClass: 'write',
      window: 'minute',
    });
  });

  it('spends the request budget before it waits for a slot', async () => {
    consume.mockRejectedValue(REFUSAL);

    await expect(
      guard.canActivate(contextFor(new FakeResponse())),
    ).rejects.toBe(REFUSAL);
    expect(acquire).not.toHaveBeenCalled();
  });

  it('never counts a client that left while it waited as abuse', async () => {
    const res = new FakeResponse();
    acquire.mockImplementation(() => {
      res.leave();
      return Promise.reject(NO_FREE_SLOT);
    });

    await expect(guard.canActivate(contextFor(res))).rejects.toBe(NO_FREE_SLOT);
    expect(recordRefusal).not.toHaveBeenCalled();
  });

  it('counts a client that spent its budget as abuse even after it left', async () => {
    consume.mockRejectedValue(REFUSAL);
    const res = new FakeResponse();
    res.leave();

    await expect(guard.canActivate(contextFor(res))).rejects.toBe(REFUSAL);
    expect(recordRefusal).toHaveBeenCalledTimes(1);
  });

  it('still refuses cleanly when the abuse counter is unreachable', async () => {
    consume.mockRejectedValue(REFUSAL);
    recordRefusal.mockRejectedValue(new Error('redis is down'));

    await expect(
      guard.canActivate(contextFor(new FakeResponse())),
    ).rejects.toBe(REFUSAL);
  });
});
