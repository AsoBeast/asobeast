import { Injectable } from '@nestjs/common';
import { DAY_SECONDS } from '@asobeast/shared';
import type { Redis } from 'ioredis';
import { FailFastRedis } from '../../redis/fail-fast-redis';
import { REFUND_ONE } from '../on-demand.limiter';
import { RequestThrottledError } from './rate-limit.errors';
import { secondsUntilReset, windowKey } from './window';

export const CONFIRMATIONS_PER_ACCOUNT_PER_DAY = 5;

const HOUR_SECONDS = 60 * 60;

export type GiveBack = () => Promise<void>;

@Injectable()
export class SignupRepeatLimiter {
  constructor(private readonly redis: FailFastRedis) {}

  async claimSignup(
    visitor: string,
    limit: number,
    now = new Date(),
  ): Promise<GiveBack> {
    const key = windowKey('signup', visitor, 'created', HOUR_SECONDS, now);
    const signups = await this.redis.run((client) =>
      countOne(client, key, HOUR_SECONDS),
    );
    const giveBack = () => this.giveBack(key);
    if (signups <= limit) return giveBack;

    await giveBack();
    throw new RequestThrottledError(
      secondsUntilReset(HOUR_SECONDS, now),
      'Too many sign ups from your network.',
    );
  }

  async assertConfirmationLeft(
    userId: string,
    now = new Date(),
  ): Promise<void> {
    const delivered = await this.redis.run((client) =>
      client.get(confirmationKey(userId, now)),
    );
    if (Number(delivered) < CONFIRMATIONS_PER_ACCOUNT_PER_DAY) return;

    throw new RequestThrottledError(
      secondsUntilReset(DAY_SECONDS, now),
      'Too many confirmation emails were requested for this account. Use the newest one you received.',
    );
  }

  async recordConfirmation(userId: string, now = new Date()): Promise<void> {
    await this.redis
      .run((client) =>
        countOne(client, confirmationKey(userId, now), DAY_SECONDS),
      )
      .catch(() => undefined);
  }

  private async giveBack(key: string): Promise<void> {
    await this.redis
      .run((client) => client.eval(REFUND_ONE, 1, key))
      .catch(() => undefined);
  }
}

function confirmationKey(userId: string, now: Date): string {
  return windowKey('signup', userId, 'link', DAY_SECONDS, now);
}

async function countOne(
  client: Redis,
  key: string,
  windowSeconds: number,
): Promise<number> {
  const count = await client.incr(key);
  if (count === 1) await client.expire(key, windowSeconds);
  return count;
}
