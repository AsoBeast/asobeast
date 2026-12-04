import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { FLOW_PRODUCERS, QUEUES } from '../jobs/jobs.types';
import { StoreProvidersModule } from '../store-providers/store-providers.module';
import { AppLocalizationsService } from './app-localizations.service';
import { CompetitorSearchPlanner } from './competitor-search.planner';
import { FirstPositionChecks } from './first-position-checks';
import { KeywordBreakdownService } from './keyword-breakdown.service';
import { KeywordFieldService } from './keyword-field.service';
import { KeywordFieldWriter } from './keyword-field-writer';
import { KeywordBulkService } from './keyword-bulk.service';
import { KeywordImportService } from './keyword-import.service';
import { KeywordPairTracker } from './keyword-pair-tracker';
import { KeywordSuggestionService } from './keyword-suggestion.service';
import { KeywordTracker } from './keyword-tracker';
import { KeywordsController } from './keywords.controller';
import { ListingTargetsService } from './listing-targets/listing-targets.service';
import { LocalizationCapturePending } from './localization-capture-pending';
import { LocalizationsController } from './localizations.controller';
import { LocalizedKeywordFieldService } from './localized-keyword-field.service';
import { KeywordsService } from './keywords.service';
import { MarketKeywordFieldsService } from './market-keyword-fields.service';
import { MarketListingRequests } from './market-listing.requests';
import { SpiderService } from './spider.service';
import { StoreSuggestions } from './store-suggestions';
import { TrackedKeywordAccess } from './tracked-keyword.access';

@Module({
  imports: [
    StoreProvidersModule,
    BullModule.registerQueue(
      { name: QUEUES.APP_STORE },
      { name: QUEUES.GPLAY },
    ),
    BullModule.registerFlowProducer({ name: FLOW_PRODUCERS.FIRST_RUN }),
  ],
  controllers: [KeywordsController, LocalizationsController],
  providers: [
    AppLocalizationsService,
    CompetitorSearchPlanner,
    FirstPositionChecks,
    KeywordBreakdownService,
    KeywordsService,
    KeywordFieldService,
    KeywordFieldWriter,
    KeywordBulkService,
    KeywordImportService,
    KeywordPairTracker,
    KeywordSuggestionService,
    KeywordTracker,
    ListingTargetsService,
    LocalizationCapturePending,
    LocalizedKeywordFieldService,
    MarketKeywordFieldsService,
    MarketListingRequests,
    SpiderService,
    StoreSuggestions,
    TrackedKeywordAccess,
  ],
  exports: [
    AppLocalizationsService,
    FirstPositionChecks,
    KeywordsService,
    KeywordFieldService,
    KeywordFieldWriter,
    KeywordSuggestionService,
    KeywordTracker,
    MarketListingRequests,
    SpiderService,
    TrackedKeywordAccess,
  ],
})
export class KeywordsModule {}
