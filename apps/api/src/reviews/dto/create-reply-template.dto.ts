import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  type CreateReviewReplyTemplateRequest,
  REVIEW_REPLY_MAX_CHARS,
  REVIEW_REPLY_TEMPLATE_NAME_MAX,
  type Store,
  STORES,
} from '@asobeast/shared';
import { Trimmed } from '../../common/validation/trimmed.decorator';
import { IsReplyTemplateText } from './is-reply-template-text';

export class CreateReplyTemplateDto implements CreateReviewReplyTemplateRequest {
  @ApiProperty({
    example: 'Thanks',
    maxLength: REVIEW_REPLY_TEMPLATE_NAME_MAX,
    description: 'Unique in the workspace',
  })
  @Trimmed()
  @IsString()
  @IsNotEmpty()
  @MaxLength(REVIEW_REPLY_TEMPLATE_NAME_MAX)
  name!: string;

  @ApiProperty({
    example: 'Hi {author}, thank you for using {app}.',
    maxLength: REVIEW_REPLY_MAX_CHARS,
    description:
      'May use {author}, {app} and {version}, the version the review was written on. Anything else in braces is refused.',
  })
  @Trimmed()
  @IsNotEmpty()
  @IsReplyTemplateText()
  text!: string;

  @ApiPropertyOptional({
    enum: STORES,
    nullable: true,
    description: 'The store the template is for, null for both',
  })
  @IsOptional()
  @IsIn(STORES)
  store?: Store | null;
}
