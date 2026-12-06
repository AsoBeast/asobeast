import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsOptional, Matches } from 'class-validator';
import { UTC_DATE_PATTERN } from '@asobeast/shared';
import { NotBefore } from '../../common/validation/not-before.decorator';

export class DailyRunsQueryDto {
  @ApiPropertyOptional({
    example: '2026-12-01',
    pattern: UTC_DATE_PATTERN.source,
    description: 'Inclusive UTC date',
  })
  @IsOptional()
  @Matches(UTC_DATE_PATTERN)
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-06',
    pattern: UTC_DATE_PATTERN.source,
    description: 'Inclusive UTC date',
  })
  @IsOptional()
  @Matches(UTC_DATE_PATTERN)
  @IsISO8601({ strict: true })
  @NotBefore('from')
  to?: string;
}
