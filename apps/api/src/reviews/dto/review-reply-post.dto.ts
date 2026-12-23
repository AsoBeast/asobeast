import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  REVIEW_REPLY_MAX_CHARS,
  type ReviewReplyPostRequest,
} from '@asobeast/shared';

export class ReviewReplyPostDto implements ReviewReplyPostRequest {
  @ApiPropertyOptional({
    description:
      'Reads the review from its store first and posts nothing when the reply there is not one AsoBeast knows',
  })
  @IsOptional()
  @IsBoolean()
  onlyIfUnchanged?: boolean;

  @ApiPropertyOptional({
    maxLength: REVIEW_REPLY_MAX_CHARS,
    description:
      'The reply text the person confirmed. Posts nothing when the saved text is another one',
  })
  @IsOptional()
  @IsString()
  @MaxLength(REVIEW_REPLY_MAX_CHARS)
  shownText?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'The store reply the person saw, null for none. Posts nothing when AsoBeast holds another one',
  })
  @IsOptional()
  @IsString()
  shownStoreReply?: string | null;
}
