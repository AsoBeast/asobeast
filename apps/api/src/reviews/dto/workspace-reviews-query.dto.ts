import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  QUERY_BOUNDS,
  REVIEW_LIST_APPS_MAX,
  REVIEW_REPLY_STATES,
  REVIEW_SORTS,
  STORES,
  type ReviewReplyState,
  type ReviewSort,
  type Store,
  type WorkspaceReviewQuery,
} from '@asobeast/shared';
import { commaList } from '../../common/comma-list';
import { IsIsoDate } from '../../common/validation/iso-date.decorator';

export class WorkspaceReviewsQueryDto implements WorkspaceReviewQuery {
  @ApiPropertyOptional({
    description: 'Only reviews of these apps, comma separated',
    type: String,
    isArray: true,
    maxItems: REVIEW_LIST_APPS_MAX,
  })
  @IsOptional()
  @Transform(commaList)
  @IsArray()
  @ArrayMaxSize(REVIEW_LIST_APPS_MAX)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  appId?: string[];

  @ApiPropertyOptional({ enum: STORES })
  @IsOptional()
  @IsIn(STORES)
  store?: Store;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  folderId?: string;

  @ApiPropertyOptional({ type: 'integer' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(QUERY_BOUNDS.reviewScore.min)
  @Max(QUERY_BOUNDS.reviewScore.max)
  score?: number;

  @ApiPropertyOptional({
    description: 'Only reviews written on or after this UTC date',
    example: '2026-09-15',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsIsoDate()
  from?: string;

  @ApiPropertyOptional({
    description: 'Only reviews in any of these states, comma separated',
    enum: REVIEW_REPLY_STATES,
    isArray: true,
  })
  @IsOptional()
  @Transform(commaList)
  @IsArray()
  @IsIn(REVIEW_REPLY_STATES, { each: true })
  replyState?: ReviewReplyState[];

  @ApiPropertyOptional({ enum: REVIEW_SORTS, default: 'newest' })
  @IsOptional()
  @IsIn(REVIEW_SORTS)
  sort: ReviewSort = 'newest';

  @ApiPropertyOptional({
    description: 'The nextCursor of the page before',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;

  @ApiPropertyOptional({ type: 'integer' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(QUERY_BOUNDS.reviewsLimit.min)
  @Max(QUERY_BOUNDS.reviewsLimit.max)
  limit: number = QUERY_BOUNDS.reviewsLimit.default;
}
