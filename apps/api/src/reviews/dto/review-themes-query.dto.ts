import { ApiPropertyOptional, PickType } from '@nestjs/swagger';
import {
  REVIEW_THEME_COMPARISONS,
  type ReviewThemeComparison,
} from '@asobeast/shared';
import { IsIn, IsOptional } from 'class-validator';
import { ReviewsQueryDto } from './reviews-query.dto';

export class ReviewThemesQueryDto extends PickType(ReviewsQueryDto, [
  'score',
  'version',
  'from',
  'replyState',
  'sort',
]) {
  @ApiPropertyOptional({
    enum: REVIEW_THEME_COMPARISONS,
    description:
      'Compare each theme with the period of the same length right before `from`. Needs `from`',
  })
  @IsOptional()
  @IsIn([...REVIEW_THEME_COMPARISONS])
  compare?: ReviewThemeComparison;
}
