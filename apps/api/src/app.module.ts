import { Module, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { SentryModule } from '@sentry/nestjs/setup';
import { AccountModule } from './account/account.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ShutdownReporter } from './graceful-shutdown';
import { AlertsModule } from './alerts/alerts.module';
import { BillingModule } from './billing/billing.module';
import { AuthGuard } from './auth/guards/auth.guard';
import { EntitlementGuard } from './auth/guards/entitlement.guard';
import { SuspensionGuard } from './auth/abuse/suspension.guard';
import { TokenScopeGuard } from './auth/guards/token-scope.guard';
import { RateLimitGuard } from './auth/rate-limit/rate-limit.guard';
import { QueueReachableGuard } from './redis/queue-reachable.guard';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { LoggingModule } from './common/logging/logging.module';
import { StorableTextPipe } from './common/validation/storable-text.pipe';
import { ObservabilityModule } from './observability/observability.module';
import { TenancyModule } from './common/tenancy/tenancy.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { ActionsModule } from './actions/actions.module';
import { AnnotationsModule } from './annotations/annotations.module';
import { ChecklistModule } from './checklist/checklist.module';
import { KeywordInspectionsModule } from './keyword-inspections/keyword-inspections.module';
import { AppsModule } from './apps/apps.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CompetitorsModule } from './competitors/competitors.module';
import { ChartsModule } from './charts/charts.module';
import { McpModule } from './mcp/mcp.module';
import { MetadataModule } from './metadata/metadata.module';
import { HealthModule } from './health/health.module';
import { QuotaModule } from './auth/quota.module';
import { LocaleHeadersInterceptor } from './i18n/locale-headers.interceptor';
import { JobsModule } from './jobs/jobs.module';
import { KeywordLoadModule } from './keyword-load/keyword-load.module';
import { KeywordDiscoveryModule } from './keyword-discovery/keyword-discovery.module';
import { MetricsModule } from './metrics/metrics.module';
import { PrismaModule } from './prisma/prisma.module';
import { FailFastRedisModule } from './redis/fail-fast-redis.module';
import { ReviewsModule } from './reviews/reviews.module';
import { SecretBoxModule } from './store-connect/secret-box.module';
import { StoreConnectModule } from './store-connect/store-connect.module';
import { SupportModule } from './support/support.module';
import { envConfigModule } from './config/env-config.module';

@Module({
  imports: [
    SentryModule.forRoot(),
    envConfigModule(),
    TenancyModule,
    LoggingModule,
    ObservabilityModule,
    PrismaModule,
    FailFastRedisModule,
    SecretBoxModule,
    AuthModule,
    QuotaModule,
    HealthModule,
    JobsModule,
    MetricsModule,
    AppsModule,
    KeywordDiscoveryModule,
    AnalyticsModule,
    KeywordLoadModule,
    AnnotationsModule,
    ChecklistModule,
    KeywordInspectionsModule,
    StoreConnectModule,
    AuditModule,
    ActionsModule,
    McpModule,
    MetadataModule,
    CompetitorsModule,
    ChartsModule,
    AlertsModule,
    ReviewsModule,
    BillingModule,
    AccountModule,
    SupportModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    ShutdownReporter,
    { provide: APP_PIPE, useClass: StorableTextPipe },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: LocaleHeadersInterceptor },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: EntitlementGuard },
    { provide: APP_GUARD, useClass: SuspensionGuard },
    { provide: APP_GUARD, useClass: TokenScopeGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: QueueReachableGuard },
  ],
})
export class AppModule {}
