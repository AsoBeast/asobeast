import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { KeywordsModule } from '../keywords/keywords.module';
import { MetadataModule } from '../metadata/metadata.module';
import { QUEUES } from '../jobs/jobs.types';
import { ScreenshotsModule } from '../screenshots/screenshots.module';
import { StoreProvidersModule } from '../store-providers/store-providers.module';
import { AuditAiRunsService } from './audit-ai-runs.service';
import { AuditAiService } from './audit-ai.service';
import { AuditContextLoader } from './audit-context.loader';
import { AuditCreativeWorker } from './audit-creative.worker';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';
import { CreativeImages } from './creative/creative-images';

@Module({
  imports: [
    AiModule,
    AnalyticsModule,
    KeywordsModule,
    MetadataModule,
    ScreenshotsModule,
    StoreProvidersModule,
    BullModule.registerQueue({ name: QUEUES.AI }),
  ],
  controllers: [AuditController],
  providers: [
    AuditService,
    AuditContextLoader,
    AuditAiService,
    AuditAiRunsService,
    AuditCreativeWorker,
    CreativeImages,
  ],
  exports: [AuditService],
})
export class AuditModule {}
