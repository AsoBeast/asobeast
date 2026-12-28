import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { KeywordLoadModule } from '../keyword-load/keyword-load.module';
import { KeywordsModule } from '../keywords/keywords.module';
import { ScreenshotsModule } from '../screenshots/screenshots.module';
import { CoveragePreviewService } from './coverage-preview.service';
import { MetadataAssistantController } from './metadata-assistant.controller';
import { MetadataAssistantService } from './metadata-assistant.service';
import { MetadataController } from './metadata.controller';
import { MetadataService } from './metadata.service';

@Module({
  imports: [AiModule, KeywordLoadModule, KeywordsModule, ScreenshotsModule],
  controllers: [MetadataController, MetadataAssistantController],
  providers: [
    MetadataService,
    MetadataAssistantService,
    CoveragePreviewService,
  ],
  exports: [MetadataService, CoveragePreviewService],
})
export class MetadataModule {}
