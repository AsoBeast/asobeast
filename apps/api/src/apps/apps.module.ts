import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ActionRunModule } from '../actions/action-run.module';
import { AlertsModule } from '../alerts/alerts.module';
import { ChangesModule } from '../changes/changes.module';
import { FLOW_PRODUCERS, QUEUES } from '../jobs/jobs.types';
import { KeywordDiscoveryModule } from '../keyword-discovery/keyword-discovery.module';
import { KeywordsModule } from '../keywords/keywords.module';
import { ScreenshotsModule } from '../screenshots/screenshots.module';
import { StoreConnectModule } from '../store-connect/store-connect.module';
import { StoreProvidersModule } from '../store-providers/store-providers.module';
import { AppCaptureService } from './app-capture.service';
import { AppFoldersController } from './app-folders.controller';
import { AppFoldersService } from './app-folders.service';
import { AppGroupsService } from './app-groups.service';
import { AppSetupController } from './app-setup.controller';
import { AppSetupService } from './app-setup.service';
import { AppsController } from './apps.controller';
import { AppsService } from './apps.service';
import { FirstRunScheduler } from './first-run.scheduler';
import { ListingAlerts } from './listing-alerts.service';
import { ListingCaptureService } from './listing-capture.service';
import { ListingReadService } from './listing-read.service';
import { LocalizationDetectionController } from './localization-detection.controller';
import { LocalizationDetection } from './localization-detection.service';
import { LocalizedListingCapture } from './localized-listing-capture.service';
import { LocalizedCaptureSettlement } from './localized-capture-settlement';
import { LocalizationBackfill } from './localization-backfill.service';
import { LocalizationBackfillQueue } from './localization-backfill.queue';
import { MarketLocalizationRecorder } from './market-localization-recorder';
import { DefaultLocalizationRecorder } from './default-localization-recorder';
import { MarketSeedController } from './market-seed.controller';
import { MarketSeedService } from './market-seed.service';
import { MarketSuggestionsController } from './market-suggestions.controller';
import { MarketSuggestionsService } from './market-suggestions.service';
import { ShelfRecorder } from './shelf-recorder';
import { StoreSearchController } from './store-search.controller';
import { StoreSearchService } from './store-search.service';
import { SubtitleBackfill } from './subtitle-backfill.service';

@Module({
  imports: [
    ActionRunModule,
    AlertsModule,
    StoreProvidersModule,
    StoreConnectModule,
    KeywordsModule,
    KeywordDiscoveryModule,
    ChangesModule,
    ScreenshotsModule,
    BullModule.registerQueue(
      { name: QUEUES.APP_STORE },
      { name: QUEUES.GPLAY },
      { name: QUEUES.PIPELINE },
    ),
    BullModule.registerFlowProducer({ name: FLOW_PRODUCERS.FIRST_RUN }),
  ],
  controllers: [
    AppsController,
    AppFoldersController,
    AppSetupController,
    LocalizationDetectionController,
    MarketSeedController,
    MarketSuggestionsController,
    StoreSearchController,
  ],
  providers: [
    AppsService,
    AppCaptureService,
    AppFoldersService,
    AppGroupsService,
    AppSetupService,
    FirstRunScheduler,
    ListingCaptureService,
    ListingAlerts,
    ListingReadService,
    LocalizationDetection,
    LocalizedListingCapture,
    LocalizedCaptureSettlement,
    LocalizationBackfill,
    LocalizationBackfillQueue,
    MarketLocalizationRecorder,
    DefaultLocalizationRecorder,
    ShelfRecorder,
    MarketSeedService,
    MarketSuggestionsService,
    StoreSearchService,
    SubtitleBackfill,
  ],
  exports: [
    AppsService,
    AppCaptureService,
    AppFoldersService,
    LocalizationBackfill,
    LocalizationDetection,
    SubtitleBackfill,
  ],
})
export class AppsModule {}
