import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  mcpRateRule,
  nextPlan,
  rateRules,
  type PlanLimit,
  type RateLimitDetail,
  type RateClass,
  type RateRule,
  type PlanLimits,
  type PlanName,
} from '@asobeast/shared';
import {
  MCP_REQUESTS,
  oversizedBatchMessage,
  RateLimitExceededError,
  rateLimitMessage,
} from './rate-limit.errors';
import { FailFastRedis } from '../../redis/fail-fast-redis';
import { pause } from '../../store-providers/store-deadline';
import { secondsUntilReset, windowKey } from './window';

const CONCURRENCY_TTL_MS = 60_000;

const CONCURRENCY_RENEWAL_MS = CONCURRENCY_TTL_MS / 2;

export const SLOT_WAIT_MS = 4_000;

const SLOT_RETRY_MS = 100;

const ADMIT_SLOT = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[2]) then return 0 end
redis.call('ZADD', KEYS[1], ARGV[3], ARGV[4])
redis.call('PEXPIRE', KEYS[1], ARGV[5])
return 1
`;

const RENEW_SLOT = `
if not redis.call('ZSCORE', KEYS[1], ARGV[1]) then return 0 end
redis.call('ZADD', KEYS[1], ARGV[2], ARGV[1])
redis.call('PEXPIRE', KEYS[1], ARGV[3])
return 1
`;

export interface RateUsage {
  rule: RateRule;
  used: number;
  resetSeconds: number;
}

export type RateRelease = () => Promise<void>;

export interface RateScope {
  workspaceId: string;
  personId?: string;
  plan: PlanName;
  limits: PlanLimits;
}

const PARALLEL_SLOT = 'a parallel request slot';

function holderOf({ workspaceId, personId }: RateScope): string {
  return personId ? `person:${personId}` : workspaceId;
}

function keyOf(scope: RateScope, rule: RateRule, now: Date): string {
  return windowKey(
    'rate',
    holderOf(scope),
    `${rule.budget}:${rule.window}`,
    rule.windowSeconds,
    now,
  );
}

@Injectable()
export class RequestRateLimiter {
  private readonly logger = new Logger(RequestRateLimiter.name);

  constructor(private readonly redis: FailFastRedis) {}

  async consume(
    scope: RateScope,
    rateClass: RateClass,
    now = new Date(),
  ): Promise<RateUsage[]> {
    const rules = rateRules(scope.limits, rateClass);
    if (rules.length === 0) return [];

    const usage: RateUsage[] = [];
    try {
      for (const rule of rules) {
        const counted = await this.count(scope, rateClass, rule, now);
        if (!counted) break;
        usage.push(counted);
      }
    } catch (refusal) {
      await this.giveBackUnits(scope, usage, now);
      throw refusal;
    }
    return usage;
  }

  async consumeMcp(
    scope: RateScope,
    cost: number,
    now = new Date(),
  ): Promise<void> {
    const rule = mcpRateRule(scope.limits);
    if (!rule) return;
    if (cost > rule.limit) {
      const detail = this.detailOf(
        scope,
        'read',
        rule.window,
        rule.limit,
        secondsUntilReset(rule.windowSeconds, now),
      );
      throw new RateLimitExceededError(
        detail,
        oversizedBatchMessage(detail, cost),
      );
    }
    await this.count(scope, 'read', rule, now, cost);
  }

  private async count(
    scope: RateScope,
    rateClass: RateClass,
    rule: RateRule,
    now: Date,
    cost = 1,
  ): Promise<RateUsage | null> {
    const key = keyOf(scope, rule, now);
    const used = await this.redis.runOpen(async (client) => {
      const hits = await client.incrby(key, cost);
      if (hits === cost) await client.expire(key, rule.windowSeconds);
      return hits;
    }, null);
    if (used === null) return null;
    const resetSeconds = secondsUntilReset(rule.windowSeconds, now);
    if (used > rule.limit) {
      const detail = this.detailOf(
        scope,
        rateClass,
        rule.window,
        rule.limit,
        resetSeconds,
      );
      throw new RateLimitExceededError(
        detail,
        rateLimitMessage(
          detail,
          rule.budget === 'mcp' ? MCP_REQUESTS : undefined,
        ),
      );
    }
    return { rule, used, resetSeconds };
  }

  private async giveBackUnits(
    scope: RateScope,
    usage: RateUsage[],
    now: Date,
  ): Promise<void> {
    for (const { rule } of usage) {
      const key = keyOf(scope, rule, now);
      await this.tryUpdate('a rate limit unit', async (client) => {
        await client.decr(key);
        await client.expire(key, rule.windowSeconds);
      });
    }
  }

  async acquire(
    scope: RateScope,
    settled: AbortSignal,
  ): Promise<RateRelease | null> {
    const limit = scope.limits.apiConcurrentRequests;
    if (limit === null) return null;

    const key = `asobeast:concurrency:${holderOf(scope)}`;
    const member = randomUUID();
    const deadline = Date.now() + SLOT_WAIT_MS;

    do {
      const admitted = await this.admit(key, member, limit);
      if (admitted === null) {
        void this.giveBack(key, member);
        return null;
      }
      if (admitted) return this.leaseOf(key, member);
    } while ((await pause(SLOT_RETRY_MS, settled)) && Date.now() < deadline);
    throw new RateLimitExceededError(
      this.detailOf(scope, 'read', 'concurrent', limit, 1),
    );
  }

  private admit(
    key: string,
    member: string,
    limit: number,
  ): Promise<boolean | null> {
    const now = Date.now();
    return this.redis.runOpen<boolean | null>(async (client) => {
      const admitted: unknown = await client.eval(
        ADMIT_SLOT,
        1,
        key,
        now - CONCURRENCY_TTL_MS,
        limit,
        now,
        member,
        CONCURRENCY_TTL_MS,
      );
      return admitted === 1;
    }, null);
  }

  private leaseOf(key: string, member: string): RateRelease {
    const renewal = setInterval(() => {
      void this.tryUpdate(PARALLEL_SLOT, (client) =>
        client.eval(RENEW_SLOT, 1, key, member, Date.now(), CONCURRENCY_TTL_MS),
      );
    }, CONCURRENCY_RENEWAL_MS);
    renewal.unref();

    return async () => {
      clearInterval(renewal);
      await this.giveBack(key, member);
    };
  }

  private giveBack(key: string, member: string): Promise<void> {
    return this.tryUpdate(PARALLEL_SLOT, (client) => client.zrem(key, member));
  }

  private async tryUpdate(
    subject: string,
    update: (client: Redis) => Promise<unknown>,
  ): Promise<void> {
    try {
      await this.redis.runOpen(update, null);
    } catch (error) {
      this.logger.warn(`${subject} could not be updated`, error);
    }
  }

  private detailOf(
    scope: RateScope,
    rateClass: RateClass,
    window: RateRule['window'],
    limit: PlanLimit,
    resetSeconds: number,
  ): RateLimitDetail {
    return {
      window,
      rateClass,
      plan: scope.plan,
      limit: limit ?? 0,
      resetSeconds,
      upgradeTo: nextPlan(scope.plan),
    };
  }
}
