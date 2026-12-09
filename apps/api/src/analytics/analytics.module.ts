import { Module } from '@nestjs/common';
import { AnnotationsModule } from '../annotations/annotations.module';
import { ChangesModule } from '../changes/changes.module';
import { KeywordsModule } from '../keywords/keywords.module';
import { StoreIndexModule } from '../store-index/store-index.module';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { BrandKeywords } from './brand-keywords';
import { DigestService } from './digest.service';
import { PeerComparisonReader } from './peer-comparison.reader';
import { PeerComparisonService } from './peer-comparison.service';
import { PortfolioController } from './portfolio.controller';
import { PortfolioHistoryService } from './portfolio-history.service';
import { PortfolioInsightsService } from './portfolio-insights.service';
import { PortfolioSignals } from './portfolio-signals.service';
import { PortfolioService } from './portfolio.service';
import { RankingsComparisonService } from './rankings-comparison.service';
import { ShareOfVoiceService } from './share-of-voice.service';

@Module({
  imports: [KeywordsModule, ChangesModule, AnnotationsModule, StoreIndexModule],
  controllers: [AnalyticsController, PortfolioController],
  providers: [
    AnalyticsService,
    DigestService,
    PortfolioService,
    PortfolioSignals,
    PortfolioInsightsService,
    PortfolioHistoryService,
    ShareOfVoiceService,
    BrandKeywords,
    RankingsComparisonService,
    PeerComparisonReader,
    PeerComparisonService,
  ],
  exports: [
    AnalyticsService,
    DigestService,
    PortfolioService,
    PeerComparisonReader,
  ],
})
export class AnalyticsModule {}
