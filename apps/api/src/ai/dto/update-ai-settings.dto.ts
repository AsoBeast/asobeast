import {
  AI_PROVIDERS,
  type AiProvider,
  type UpdateAiSettingsRequest,
} from '@asobeast/shared';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

const MAX_API_KEY_LENGTH = 512;
const MAX_BASE_URL_LENGTH = 512;
const MAX_MODEL_LENGTH = 200;

export class UpdateAiSettingsDto implements UpdateAiSettingsRequest {
  @ApiPropertyOptional({ enum: AI_PROVIDERS })
  @IsOptional()
  @IsIn(AI_PROVIDERS)
  provider?: AiProvider;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: MAX_API_KEY_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_API_KEY_LENGTH)
  apiKey?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: MAX_BASE_URL_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_BASE_URL_LENGTH)
  baseUrl?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: MAX_MODEL_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_MODEL_LENGTH)
  model?: string | null;
}
