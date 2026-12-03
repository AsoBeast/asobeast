import { ApiPropertyOptional } from '@nestjs/swagger';
import { COUNTRY_PATTERN, QUERY_BOUNDS } from '@asobeast/shared';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Matches, Max, Min } from 'class-validator';

export class StoreFunnelQueryDto {
  @ApiPropertyOptional({
    example: 'de',
    pattern: COUNTRY_PATTERN.source,
    description:
      'Count only the storefront of this market. Omitted means every market the console reports.',
  })
  @IsOptional()
  @Matches(COUNTRY_PATTERN)
  country?: string;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: QUERY_BOUNDS.storeFunnelDays.min,
    maximum: QUERY_BOUNDS.storeFunnelDays.max,
    default: QUERY_BOUNDS.storeFunnelDays.default,
    description: 'Days the answer covers, ending today',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(QUERY_BOUNDS.storeFunnelDays.min)
  @Max(QUERY_BOUNDS.storeFunnelDays.max)
  days: number = QUERY_BOUNDS.storeFunnelDays.default;
}
