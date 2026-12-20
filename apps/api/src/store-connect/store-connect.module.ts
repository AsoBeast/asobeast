import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ActionRunModule } from '../actions/action-run.module';
import { AlertsModule } from '../alerts/alerts.module';
import { KeywordsModule } from '../keywords/keywords.module';
import { QUEUES } from '../jobs/jobs.types';
import { AscApiFactory } from './asc-api.factory';
import { AscFeaturingSync } from './asc-featuring-sync.service';
import { AscKeywordFieldSync } from './asc-keyword-field-sync.service';
import { AscReportSync } from './asc-report-sync.service';
import { AscReviewReplySync } from './asc-review-reply-sync.service';
import { ASC_TRANSPORT, undiciTransport } from './asc-transport';
import { FunnelSpikeAlerts } from './funnel-spike-alerts.service';
import { FunnelSpikesService } from './funnel-spikes.service';
import { GcsApiFactory } from './play/gcs-api.factory';
import { GCS_TRANSPORT, undiciGcsTransport } from './play/gcs-transport';
import { googleOAuthClientProvider } from './play/google-sign-in';
import { PlayReportSync } from './play/play-report-sync.service';
import { PlaySignIn } from './play/play-sign-in.service';
import { PlaySignInController } from './play-sign-in.controller';
import { KeywordFieldImportController } from './keyword-field-import.controller';
import { KeywordFieldImportService } from './keyword-field-import.service';
import { StoreConnectionService } from './store-connection.service';
import { StoreConnectionsController } from './store-connections.controller';
import { AppStoreKeys, PlayKeys } from './store-keys';
import { StoreFunnelController } from './store-funnel.controller';
import { StoreFunnelService } from './store-funnel.service';
import { StoreReportApplier } from './store-report-applier';
import { StoreReportQueue } from './store-report-queue';
import { StoreReportRequester } from './store-report-requester';
import { StoreReportSyncService } from './store-report-sync.service';
import { StoreReportsWorker } from './store-reports.worker';

@Module({
  imports: [
    BullModule.registerQueue({ name: QUEUES.STORE_CONNECT }),
    AlertsModule,
    KeywordsModule,
    ActionRunModule,
  ],
  controllers: [
    StoreConnectionsController,
    PlaySignInController,
    StoreFunnelController,
    KeywordFieldImportController,
  ],
  providers: [
    KeywordFieldImportService,
    { provide: ASC_TRANSPORT, useValue: undiciTransport },
    AscApiFactory,
    { provide: GCS_TRANSPORT, useValue: undiciGcsTransport },
    googleOAuthClientProvider,
    GcsApiFactory,
    PlaySignIn,
    AppStoreKeys,
    PlayKeys,
    StoreConnectionService,
    StoreReportQueue,
    StoreReportRequester,
    StoreReportApplier,
    AscReportSync,
    AscKeywordFieldSync,
    AscFeaturingSync,
    AscReviewReplySync,
    PlayReportSync,
    StoreReportSyncService,
    StoreReportsWorker,
    StoreFunnelService,
    FunnelSpikesService,
    FunnelSpikeAlerts,
  ],
  exports: [
    StoreConnectionService,
    StoreReportQueue,
    StoreReportSyncService,
    StoreFunnelService,
  ],
})
export class StoreConnectModule {}
