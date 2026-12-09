import { ApiPropertyOptional } from '@nestjs/swagger';
import { COUNTRY_PATTERN } from '@asobeast/shared';
import { IsOptional, Matches } from 'class-validator';
import { VisibilityHistoryQueryDto } from './visibility-history-query.dto';

export class PeerComparisonQueryDto extends VisibilityHistoryQueryDto {
  @ApiPropertyOptional({
    example: 'us',
    pattern: COUNTRY_PATTERN.source,
    description:
      'Two letter storefront code. Defaults to the home storefront of the app.',
  })
  @IsOptional()
  @Matches(COUNTRY_PATTERN)
  country?: string;
}
