import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import type { ReviewReplyPostRequest } from '@asobeast/shared';

export class ReviewReplyPostDto implements ReviewReplyPostRequest {
  @ApiPropertyOptional({
    description:
      'Reads the review from its store first and posts nothing when the reply there is not one AsoBeast knows',
  })
  @IsOptional()
  @IsBoolean()
  onlyIfUnchanged?: boolean;
}
