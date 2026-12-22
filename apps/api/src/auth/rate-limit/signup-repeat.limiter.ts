import { Injectable } from '@nestjs/common';
import { DAY_SECONDS } from '@asobeast/shared';
import { FailFastRedis } from '../../redis/fail-fast-redis';
import { REFUND_ONE } from '../on-demand.limiter';
import { RequestThrottledError } from './rate-limit.errors';
import { secondsUntilReset, windowKey } from './window';

export const CONFIRMATIONS_PER_ACCOUNT_PER_DAY = 5;

const HOUR_SECONDS = 60 * 60;

const CLAIM_ONE = `
if tonumber(redis.call('GET', KEYS[1]) or '0') >= tonumber(ARGV[1]) then
  return 0
end
redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], ARGV[2])
return 1
`;

export type GiveBack = () => Promise<void>;

interface Allowance {
  key: string;
  limit: number;
  windowSeconds: number;
  refusal: string;
}

@Injectable()
export class SignupRepeatLimiter {
  constructor(private readonly redis: FailFastRedis) {}

  claimSignup(
    visitor: string,
    limit: number,
    now = new Date(),
  ): Promise<GiveBack> {
    return this.claim(
      {
        key: windowKey('signup', visitor, 'created', HOUR_SECONDS, now),
        limit,
        windowSeconds: HOUR_SECONDS,
        refusal: 'Too many sign ups from your network.',
      },
      now,
    );
  }

  claimConfirmation(userId: string, now = new Date()): Promise<GiveBack> {
    return this.claim(
      {
        key: windowKey('signup', userId, 'link', DAY_SECONDS, now),
        limit: CONFIRMATIONS_PER_ACCOUNT_PER_DAY,
        windowSeconds: DAY_SECONDS,
        refusal:
          'Too many confirmation emails were requested for this account. Use the newest one you received.',
      },
      now,
    );
  }

  private async claim(
    { key, limit, windowSeconds, refusal }: Allowance,
    now: Date,
  ): Promise<GiveBack> {
    const claimed = await this.redis.run((client) =>
      client.eval(CLAIM_ONE, 1, key, limit, windowSeconds),
    );
    if (claimed === 1) return () => this.giveBack(key);

    throw new RequestThrottledError(
      secondsUntilReset(windowSeconds, now),
      refusal,
    );
  }

  private async giveBack(key: string): Promise<void> {
    await this.redis
      .run((client) => client.eval(REFUND_ONE, 1, key))
      .catch(() => undefined);
  }
}
