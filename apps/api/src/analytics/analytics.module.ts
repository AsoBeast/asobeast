import { Module } from '@nestjs/common';
import { AnnotationsModule } from '../annotations/annotations.module';
import { ChangesModule } from '../changes/changes.module';
import { KeywordsModule } from '../keywords/keywords.module';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { BrandKeywords } from './brand-keywords';
import { DigestService } from './digest.service';
import { PortfolioController } from './portfolio.controller';
import { PortfolioHistoryService } from './portfolio-history.service';
import { PortfolioInsightsService } from './portfolio-insights.service';
import { PortfolioSignals } from './portfolio-signals.service';
import { PortfolioService } from './portfolio.service';
import { RankingsComparisonService } from './rankings-comparison.service';
import { ShareOfVoiceService } from './share-of-voice.service';

@Module({
  imports: [KeywordsModule, ChangesModule, AnnotationsModule],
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
  ],
  exports: [AnalyticsService, DigestService, PortfolioService],
})
export class AnalyticsModule {}
