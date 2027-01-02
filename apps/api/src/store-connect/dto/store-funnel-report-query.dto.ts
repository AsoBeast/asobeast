import { ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { QUERY_BOUNDS, UTC_DATE_PATTERN } from '@asobeast/shared';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import { IsIsoDate } from '../../common/validation/iso-date.decorator';
import { NotBefore } from '../../common/validation/not-before.decorator';
import { StoreFunnelQueryDto } from './store-funnel-query.dto';

export class StoreFunnelReportQueryDto extends PickType(StoreFunnelQueryDto, [
  'country',
] as const) {
  @ApiPropertyOptional({
    type: 'integer',
    minimum: QUERY_BOUNDS.storeFunnelDays.min,
    maximum: QUERY_BOUNDS.storeFunnelDays.max,
    description: `Days the series covers, ending on to. Defaults to ${QUERY_BOUNDS.storeFunnelDays.default} without from, and cannot be combined with it`,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(QUERY_BOUNDS.storeFunnelDays.min)
  @Max(QUERY_BOUNDS.storeFunnelDays.max)
  days?: number;

  @ApiPropertyOptional({
    example: '2026-03-01',
    pattern: UTC_DATE_PATTERN.source,
    description: 'First day of the series, an inclusive UTC date',
  })
  @IsOptional()
  @Matches(UTC_DATE_PATTERN)
  @IsIsoDate()
  from?: string;

  @ApiPropertyOptional({
    example: '2026-04-30',
    pattern: UTC_DATE_PATTERN.source,
    description:
      'Last day of the series, an inclusive UTC date. Defaults to today and cannot be later',
  })
  @IsOptional()
  @Matches(UTC_DATE_PATTERN)
  @IsIsoDate()
  @NotBefore('from')
  to?: string;
}
