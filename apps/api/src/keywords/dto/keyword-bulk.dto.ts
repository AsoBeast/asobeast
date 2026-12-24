import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  isKeywordTagAction,
  KEYWORD_BULK_ACTIONS,
  KEYWORD_BULK_CHANGE_LIMIT,
  KeywordBulkAction,
  KeywordBulkRequest,
  normalizeKeywordTag,
} from '@asobeast/shared';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsString,
  MaxLength,
  Validate,
  ValidateIf,
} from 'class-validator';
import { KeywordTagConstraint } from './keyword-tag.constraint';

const KEYWORD_ID_MAX_LENGTH = 64;

export class KeywordBulkDto implements KeywordBulkRequest {
  @ApiProperty({ enum: KEYWORD_BULK_ACTIONS })
  @IsIn(KEYWORD_BULK_ACTIONS)
  action!: KeywordBulkAction;

  @ApiProperty({ type: [String], maxItems: KEYWORD_BULK_CHANGE_LIMIT })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(KEYWORD_BULK_CHANGE_LIMIT)
  @IsString({ each: true })
  @MaxLength(KEYWORD_ID_MAX_LENGTH, { each: true })
  keywordIds!: string[];

  @ApiPropertyOptional({
    example: 'core',
    description: 'The one tag to add or remove. Required for tag and untag.',
  })
  @ValidateIf(({ action }: KeywordBulkRequest) => isKeywordTagAction(action))
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeKeywordTag(value) : value,
  )
  @IsString()
  @Validate(KeywordTagConstraint)
  tag?: string;
}
