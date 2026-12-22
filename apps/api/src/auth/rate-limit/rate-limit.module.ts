import { Global, Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { RateLimitStorageModule } from './rate-limit-storage.module';
import { RedisThrottlerStorage } from './redis-throttler.storage';
import { AbuseMonitor } from '../abuse/abuse-monitor.service';
import { WorkspaceSuspension } from '../abuse/workspace-suspension.service';
import { CredentialRateLimiter } from './credential-rate.limiter';
import { RecoveryRateLimiter } from './recovery-rate.limiter';
import { RequestRateLimiter } from './request-rate.limiter';
import { trackerOf } from './request-tracker';
import { SignupRepeatLimiter } from './signup-repeat.limiter';

export const AUTH_THROTTLER = 'default';

const AUTH_THROTTLER_TTL_MS = 60_000;
const AUTH_THROTTLER_LIMIT = 10;

@Global()
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      imports: [RateLimitStorageModule],
      inject: [RedisThrottlerStorage],
      useFactory: (storage: RedisThrottlerStorage) => ({
        storage,
        getTracker: trackerOf,
        throttlers: [
          {
            name: AUTH_THROTTLER,
            ttl: AUTH_THROTTLER_TTL_MS,
            limit: AUTH_THROTTLER_LIMIT,
          },
        ],
      }),
    }),
  ],
  providers: [
    RequestRateLimiter,
    CredentialRateLimiter,
    RecoveryRateLimiter,
    SignupRepeatLimiter,
    AbuseMonitor,
    WorkspaceSuspension,
  ],
  exports: [
    RequestRateLimiter,
    CredentialRateLimiter,
    RecoveryRateLimiter,
    SignupRepeatLimiter,
    AbuseMonitor,
    WorkspaceSuspension,
  ],
})
export class RateLimitModule {}
