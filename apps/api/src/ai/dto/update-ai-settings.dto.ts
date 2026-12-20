import {
  AI_PROVIDERS,
  type AiProvider,
  type UpdateAiSettingsRequest,
} from '@asobeast/shared';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

export class UpdateAiSettingsDto implements UpdateAiSettingsRequest {
  @ApiPropertyOptional({ enum: AI_PROVIDERS })
  @IsOptional()
  @IsIn(AI_PROVIDERS)
  provider?: AiProvider;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  apiKey?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  baseUrl?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  model?: string | null;
}
