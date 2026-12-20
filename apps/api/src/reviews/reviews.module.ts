import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { AlertsModule } from '../alerts/alerts.module';
import { StoreConnectModule } from '../store-connect/store-connect.module';
import { StoreProvidersModule } from '../store-providers/store-providers.module';
import { AscReviewLocator } from './asc-review-locator.service';
import { ReplyTemplatesController } from './reply-templates.controller';
import { ReplyTemplatesService } from './reply-templates.service';
import { ReviewInserts } from './review-inserts';
import { ReviewRepliesController } from './review-replies.controller';
import { ReviewRepliesService } from './review-replies.service';
import { ReviewReplyAssistant } from './review-reply-assistant.service';
import { ReviewReplyPoster } from './review-reply-poster.service';
import { ReviewReplyStatsController } from './review-reply-stats.controller';
import { ReviewReplyStatsService } from './review-reply-stats.service';
import { ReviewReplyGuidelinesController } from './review-reply-guidelines.controller';
import { ReviewSpikeAlerts } from './review-spike-alerts.service';
import { ReviewThemesService } from './review-themes.service';
import { ReviewTranslationController } from './review-translation.controller';
import { ReviewTranslator } from './review-translator.service';
import { ReviewsController } from './reviews.controller';
import { ReviewsService } from './reviews.service';
import { ReviewAlerts } from './review-alerts';
import { WorkspaceReviewsController } from './workspace-reviews.controller';
import { WorkspaceReviewsService } from './workspace-reviews.service';

@Module({
  imports: [StoreProvidersModule, StoreConnectModule, AlertsModule, AiModule],
  controllers: [
    ReviewsController,
    ReviewRepliesController,
    ReviewReplyGuidelinesController,
    ReviewTranslationController,
    WorkspaceReviewsController,
    ReplyTemplatesController,
    ReviewReplyStatsController,
  ],
  providers: [
    AscReviewLocator,
    ReplyTemplatesService,
    ReviewsService,
    ReviewAlerts,
    ReviewInserts,
    ReviewRepliesService,
    ReviewReplyAssistant,
    ReviewReplyPoster,
    ReviewReplyStatsService,
    ReviewSpikeAlerts,
    ReviewThemesService,
    ReviewTranslator,
    WorkspaceReviewsService,
  ],
  exports: [ReviewsService],
})
export class ReviewsModule {}
