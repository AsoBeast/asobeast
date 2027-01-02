import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { settledSignal } from '../../common/async/settled-signal';
import type { Env } from '../../config/env';
import { AbuseMonitor } from '../abuse/abuse-monitor.service';
import type { AccountUser, AuthenticatedRequest } from '../auth.types';
import { planScopeOf } from '../plan-limits';
import {
  rateClassOf,
  skipsRateLimit,
  skipsWorkspaceBudget,
} from './rate-class';
import { applyRateHeaders, headersForUsage } from './rate-headers';
import { RateLimitExceededError } from './rate-limit.errors';
import {
  RequestRateLimiter,
  type RateRelease,
  type RateScope,
} from './request-rate.limiter';

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: RequestRateLimiter,
    private readonly config: ConfigService<Env, true>,
    private readonly abuse: AbuseMonitor,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;

    const http = context.switchToHttp();
    const req = http.getRequest<Request & AuthenticatedRequest>();
    if (!req.user || skipsRateLimit(this.reflector, context)) return true;

    const res = http.getResponse<Response>();
    const settled = settledSignal(res);
    const perPerson =
      req.credential === 'session' &&
      skipsWorkspaceBudget(this.reflector, context);
    const scope = this.scopeOf(req.user, perPerson);
    const rateClass = rateClassOf(this.reflector, context, req.method);

    try {
      const headers = headersForUsage(
        await this.limiter.consume(scope, rateClass),
      );
      if (headers) applyRateHeaders(res, headers);

      const release = await this.limiter.acquire(scope, settled);
      if (release) releaseWhenSettled(settled, release);
    } catch (error) {
      if (
        error instanceof RateLimitExceededError &&
        !leftWhileWaiting(error, settled)
      ) {
        void this.abuse
          .recordRefusal({
            workspaceId: scope.workspaceId,
            method: req.method,
            route: routeOf(req),
            rateClass,
            window: error.detail.window,
          })
          .catch(() => undefined);
      }
      throw error;
    }
    return true;
  }

  private scopeOf(user: AccountUser, perPerson: boolean): RateScope {
    const metered = this.config.get('BILLING_ENABLED', { infer: true });
    const { plan, limits } = planScopeOf(metered, user.workspace, new Date());
    const { workspaceId } = user;
    if (!perPerson) return { workspaceId, plan, limits };
    return {
      workspaceId,
      personId: user.id,
      plan,
      limits: { ...limits, apiRequestsPerDay: null },
    };
  }
}

function leftWhileWaiting(
  { detail }: RateLimitExceededError,
  settled: AbortSignal,
): boolean {
  return detail.window === 'concurrent' && settled.aborted;
}

function routeOf(req: Request): string {
  const route = (req as { route?: { path?: unknown } }).route;
  return typeof route?.path === 'string' ? route.path : req.path;
}

function releaseWhenSettled(settled: AbortSignal, release: RateRelease): void {
  const giveBack = () => void release();
  if (settled.aborted) giveBack();
  else settled.addEventListener('abort', giveBack, { once: true });
}
