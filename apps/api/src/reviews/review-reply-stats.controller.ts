import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReviewReplyStats } from '@asobeast/shared';
import {
  ReviewReplyStatsQueryDto,
  WorkspaceReplyStatsQueryDto,
} from './dto/review-reply-stats-query.dto';
import { dayOf } from './review-day';
import { ReviewReplyStatsService } from './review-reply-stats.service';

@ApiTags('reviews')
@Controller()
export class ReviewReplyStatsController {
  constructor(private readonly stats: ReviewReplyStatsService) {}

  @Get('apps/:id/reviews/reply-stats')
  @ApiOperation({
    summary:
      'How many reviews of an app have a reply, by stars, and the median time to a reply',
  })
  ofApp(
    @Param('id') id: string,
    @Query() { from }: ReviewReplyStatsQueryDto,
  ): Promise<ReviewReplyStats> {
    return this.stats.ofApp(id, dayOf(from));
  }

  @Get('reviews/reply-stats')
  @ApiOperation({
    summary:
      'How many reviews of every app in the workspace have a reply, by stars, and the median time to a reply',
  })
  ofWorkspace(
    @Query() { from, ...filter }: WorkspaceReplyStatsQueryDto,
  ): Promise<ReviewReplyStats> {
    return this.stats.ofWorkspace(filter, dayOf(from));
  }
}
