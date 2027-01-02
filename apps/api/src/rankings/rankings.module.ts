import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module';
import { KeywordsModule } from '../keywords/keywords.module';
import { StoreProvidersModule } from '../store-providers/store-providers.module';
import { EarlierRankings } from './earlier-rankings';
import { KeywordDifficultyService } from './keyword-difficulty.service';
import { RankingAlertsService } from './ranking-alerts.service';
import { RankingsController } from './rankings.controller';
import { RankingsService } from './rankings.service';
import { SerpCapture } from './serp-capture';
import { SerpController } from './serp.controller';
import { SerpService } from './serp.service';
import { TodaysChecks } from './todays-checks';

@Module({
  imports: [StoreProvidersModule, AlertsModule, KeywordsModule],
  controllers: [RankingsController, SerpController],
  providers: [
    RankingsService,
    RankingAlertsService,
    EarlierRankings,
    SerpService,
    KeywordDifficultyService,
    SerpCapture,
    TodaysChecks,
  ],
  exports: [RankingsService, SerpService, SerpCapture],
})
export class RankingsModule {}
