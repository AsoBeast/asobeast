import { PickType } from '@nestjs/swagger';
import { ReviewsQueryDto } from './reviews-query.dto';
import { WorkspaceReviewsQueryDto } from './workspace-reviews-query.dto';

export class ReviewReplyStatsQueryDto extends PickType(ReviewsQueryDto, [
  'from',
]) {}

export class WorkspaceReplyStatsQueryDto extends PickType(
  WorkspaceReviewsQueryDto,
  ['appId', 'store', 'folderId', 'from'],
) {}
