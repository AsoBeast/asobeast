import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';
import { UTC_DATE_PATTERN } from '@asobeast/shared';
import { NotBefore } from '../../common/validation/not-before.decorator';
import { IsIsoDate } from '../../common/validation/iso-date.decorator';

export class DailyRunsQueryDto {
  @ApiPropertyOptional({
    example: '2026-12-01',
    pattern: UTC_DATE_PATTERN.source,
    description: 'Inclusive UTC date',
  })
  @IsOptional()
  @Matches(UTC_DATE_PATTERN)
  @IsIsoDate()
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-06',
    pattern: UTC_DATE_PATTERN.source,
    description: 'Inclusive UTC date',
  })
  @IsOptional()
  @Matches(UTC_DATE_PATTERN)
  @IsIsoDate()
  @NotBefore('from')
  to?: string;
}
