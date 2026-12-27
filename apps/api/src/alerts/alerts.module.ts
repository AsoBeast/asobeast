import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { I18nModule } from '../i18n/i18n.module';
import { FLOW_PRODUCERS, QUEUES } from '../jobs/jobs.types';
import { AlertAppIdentities } from './alert-app-identities';
import { AlertOutbox } from './alert-outbox';
import { AlertEventFeed } from './alert-event-feed.service';
import { AlertDeliveriesService } from './alert-deliveries.service';
import { AlertMail } from './alert-mail';
import { AlertMailReader } from './alert-mail-reader';
import { AlertFlushService } from './alert-flush.service';
import { AlertsController } from './alerts.controller';
import { AlertsDispatcher } from './alerts.dispatcher';
import { DefaultAlertIntro } from './default-alert-intro';
import { DefaultAlertsMarker } from './default-alerts-marker';
import { DefaultAlertsService } from './default-alerts.service';
import { EmailAlertsController } from './email-alerts.controller';
import { ConfirmationMailLimiter } from './confirmation-mail.limiter';
import { EmailAlertConfirmationClaim } from './email-alert-confirmation-claim.service';
import { EmailAlertConfirmation } from './email-alert-confirmation.service';
import { EmailAlertUnsubscribe } from './email-alert-unsubscribe.service';
import { EmailAlertsService } from './email-alerts.service';
import { InstantAlertRelay } from './instant-alert-relay';
import { InstantDeliveries } from './instant-deliveries';
import { MailerService } from './mailer.service';
import { WebhookDelivery } from './webhook-delivery';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';

@Module({
  imports: [
    I18nModule,
    BullModule.registerQueue({ name: QUEUES.ALERTS }),
    BullModule.registerFlowProducer({ name: FLOW_PRODUCERS.ALERT_DELIVERY }),
  ],
  controllers: [WebhooksController, EmailAlertsController, AlertsController],
  providers: [
    WebhooksService,
    EmailAlertsService,
    EmailAlertUnsubscribe,
    EmailAlertConfirmation,
    EmailAlertConfirmationClaim,
    ConfirmationMailLimiter,
    AlertMail,
    AlertMailReader,
    AlertDeliveriesService,
    AlertEventFeed,
    AlertFlushService,
    WebhookDelivery,
    MailerService,
    AlertAppIdentities,
    AlertsDispatcher,
    InstantDeliveries,
    InstantAlertRelay,
    AlertOutbox,
    DefaultAlertIntro,
    DefaultAlertsMarker,
    DefaultAlertsService,
  ],
  exports: [
    AlertsDispatcher,
    AlertMail,
    AlertOutbox,
    AlertFlushService,
    DefaultAlertIntro,
    DefaultAlertsService,
    InstantAlertRelay,
    MailerService,
    WebhookDelivery,
    BullModule,
  ],
})
export class AlertsModule {}
