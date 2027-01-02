import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QUEUES } from '../jobs/jobs.types';
import { AlertsModule } from '../alerts/alerts.module';
import { AuthModule } from '../auth/auth.module';
import { Env } from '../config/env';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { BillingWebhookController } from './billing-webhook.controller';
import { BillingWebhookService } from './billing-webhook.service';
import { BillingEventQueue } from './billing-event-queue';
import { BillingReconciler } from './billing-reconciler.service';
import { AccountNotifier } from './account-notifier.service';
import { DowngradeWarner } from './downgrade-warner.service';
import { PaymentReminders } from './payment-reminders.service';
import { TrialNotifier } from './trial-notifier.service';
import { BillingWorker } from './billing.worker';
import { PriceCatalog } from './price-catalog';
import { ScheduledPlans } from './scheduled-plan';
import { STRIPE_CLIENT, createStripeClient } from './stripe.client';
import { StripeService } from './stripe.service';
import { FirstPayment } from './first-payment';
import { TrialStarts } from './trial-starts';
import { UnpaidRecovery } from './unpaid-recovery';

@Module({
  imports: [
    AlertsModule,
    AuthModule,
    BullModule.registerQueue({ name: QUEUES.BILLING }),
  ],
  controllers: [BillingController, BillingWebhookController],
  providers: [
    {
      provide: STRIPE_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        createStripeClient(config.get('STRIPE_SECRET_KEY', { infer: true })),
    },
    StripeService,
    PriceCatalog,
    BillingService,
    BillingEventQueue,
    BillingWebhookService,
    BillingReconciler,
    TrialStarts,
    FirstPayment,
    UnpaidRecovery,
    ScheduledPlans,
    AccountNotifier,
    TrialNotifier,
    PaymentReminders,
    DowngradeWarner,
    BillingWorker,
  ],
  exports: [
    StripeService,
    PriceCatalog,
    BillingService,
    BillingEventQueue,
    BillingWebhookService,
    BillingReconciler,
    AccountNotifier,
  ],
})
export class BillingModule {}
