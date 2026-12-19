import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  QUERY_BOUNDS,
  RatingsHistogram,
  ReviewList,
  ReviewReplyBulkMarkResult,
  ReviewThemes,
} from '@asobeast/shared';
import { ReviewReplyBulkMarkDto } from './dto/review-reply-bulk-mark.dto';
import { ReviewThemesQueryDto } from './dto/review-themes-query.dto';
import { ReviewsQueryDto } from './dto/reviews-query.dto';
import { ReviewRepliesService } from './review-replies.service';
import { ReviewThemesService } from './review-themes.service';
import { ReviewsService } from './reviews.service';

const dayOf = (value: string | undefined) =>
  value === undefined ? undefined : new Date(value);

@ApiTags('reviews')
@Controller('apps/:id/reviews')
export class ReviewsController {
  constructor(
    private readonly reviews: ReviewsService,
    private readonly themes: ReviewThemesService,
    private readonly replies: ReviewRepliesService,
  ) {}

  @Get()
  @ApiOperation({
    summary:
      'Stored reviews for an app, filtered by star, version, date and reply state',
  })
  list(
    @Param('id') id: string,
    @Query() query: ReviewsQueryDto,
  ): Promise<ReviewList> {
    return this.reviews.list(id, {
      score: query.score,
      version: query.version,
      from: dayOf(query.from),
      limit: query.limit,
      replyState: query.replyState,
      sort: query.sort,
    });
  }

  @Get('themes')
  @ApiOperation({
    summary:
      'Complaint and praise phrases that stand out in the reviews of an app against its period',
  })
  listThemes(
    @Param('id') id: string,
    @Query() query: ReviewThemesQueryDto,
  ): Promise<ReviewThemes> {
    return this.themes.themes(id, {
      score: query.score,
      version: query.version,
      from: dayOf(query.from),
      replyState: query.replyState,
      sort: query.sort,
    });
  }

  @Post('replied')
  @HttpCode(200)
  @ApiOkResponse({
    description: 'The ids whose reply state changed, as changed',
  })
  @ApiNotFoundResponse({
    description: 'The app, or one of the reviews, is not found',
  })
  @ApiOperation({
    summary: 'Mark several reviews as replied, or take the mark off',
    description: `Takes up to ${QUERY_BOUNDS.reviewBulkIds.max} review ids of the app and answers the ids that changed. A saved draft keeps its text, taking the mark off a review without text removes its empty reply, and a review whose store reply is known is left alone. An id already in the wanted state is skipped and a repeated id counts once. Answers 404 and changes nothing when an id belongs to no review of the app.`,
  })
  markReplied(
    @Param('id') id: string,
    @Body() dto: ReviewReplyBulkMarkDto,
  ): Promise<ReviewReplyBulkMarkResult> {
    return this.replies.markMany(id, dto);
  }

  @Get('histogram')
  @ApiOperation({
    summary: 'Ratings distribution from the latest snapshot (Google Play only)',
  })
  histogram(@Param('id') id: string): Promise<RatingsHistogram> {
    return this.reviews.histogram(id);
  }
}
