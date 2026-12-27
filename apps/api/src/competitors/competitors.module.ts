import { Module } from '@nestjs/common';
import { AppsModule } from '../apps/apps.module';
import { KeywordLoadModule } from '../keyword-load/keyword-load.module';
import { KeywordsModule } from '../keywords/keywords.module';
import { StoreProvidersModule } from '../store-providers/store-providers.module';
import { CompetitorMovesService } from './competitor-moves.service';
import { CompetitorShelfPresenceService } from './competitor-shelf-presence.service';
import { CompetitorSuggestionsService } from './competitor-suggestions.service';
import { CompetitorsController } from './competitors.controller';
import { CompetitorsService } from './competitors.service';

@Module({
  imports: [
    AppsModule,
    KeywordLoadModule,
    KeywordsModule,
    StoreProvidersModule,
  ],
  controllers: [CompetitorsController],
  providers: [
    CompetitorsService,
    CompetitorSuggestionsService,
    CompetitorShelfPresenceService,
    CompetitorMovesService,
  ],
})
export class CompetitorsModule {}
