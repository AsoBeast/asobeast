import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { JobsModule } from '../jobs/jobs.module';
import { KeywordLoadModule } from '../keyword-load/keyword-load.module';
import { MetadataModule } from '../metadata/metadata.module';
import { ActionRunModule } from './action-run.module';
import { ActionsEngineModule } from './actions-engine.module';
import { ActionsController, AppActionsController } from './actions.controller';
import { ActionsAiService } from './actions-ai.service';
import { ActionActivityService } from './action-activity.service';
import { ActionDetailService } from './action-detail.service';
import { ActionSeriesReader } from './action-series.reader';
import { ActionTransitions } from './action-transitions';
import { ActionsService } from './actions.service';
import { DraftActionsService } from './draft-actions.service';
import { MetadataDraftController } from './metadata-draft.controller';

@Module({
  imports: [
    ActionRunModule,
    ActionsEngineModule,
    AiModule,
    JobsModule,
    KeywordLoadModule,
    MetadataModule,
  ],
  controllers: [
    ActionsController,
    AppActionsController,
    MetadataDraftController,
  ],
  providers: [
    ActionsService,
    ActionsAiService,
    ActionTransitions,
    ActionDetailService,
    ActionSeriesReader,
    ActionActivityService,
    DraftActionsService,
  ],
  exports: [ActionsService],
})
export class ActionsModule {}
