import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QuotaModule } from '../../auth/quota.module';
import { RateLimitModule } from '../../auth/rate-limit/rate-limit.module';
import { CategoryRanksModule } from '../../category-ranks/category-ranks.module';
import { ChartsModule } from '../../charts/charts.module';
import { TenancyCoreModule } from '../../common/tenancy/tenancy-core.module';
import { Env } from '../../config/env';
import { envConfigModule } from '../../config/env-config.module';
import { ObservabilityModule } from '../../observability/observability.module';
import { DailyBudgetService } from '../../jobs/daily-budget.service';
import { DailyCapacity } from '../../jobs/daily-capacity.service';
import { DailyCategoryBuckets } from '../../jobs/daily-category-buckets.service';
import { DailyTargetsCollector } from '../../jobs/daily-targets.service';
import { OverLimitRegistry } from '../../jobs/over-limit.registry';
import { PrismaModule } from '../../prisma/prisma.module';
import { SecretBoxModule } from '../../store-connect/secret-box.module';
import { FailFastRedisModule } from '../../redis/fail-fast-redis.module';
import { redisConnection } from '../../redis/redis-connection';
import { ProxyPoolModule } from '../../store-providers/egress/proxy-pool.module';
import { ActionsEngineModule } from '../actions-engine.module';

@Module({
  imports: [
    envConfigModule(),
    TenancyCoreModule,
    PrismaModule,
    ObservabilityModule,
    FailFastRedisModule,
    RateLimitModule,
    SecretBoxModule,
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        connection: redisConnection(config),
      }),
      extraOptions: { manualRegistration: true },
    }),
    ProxyPoolModule,
    ActionsEngineModule,
    QuotaModule,
    CategoryRanksModule,
    ChartsModule,
  ],
  providers: [
    DailyBudgetService,
    DailyCapacity,
    DailyCategoryBuckets,
    DailyTargetsCollector,
    OverLimitRegistry,
  ],
})
export class ActionsDryRunCliModule {}
