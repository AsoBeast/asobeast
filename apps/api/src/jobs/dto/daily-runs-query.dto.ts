import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsOptional } from 'class-validator';
import { NotBefore } from '../../common/validation/not-before.decorator';

export class DailyRunsQueryDto {
  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Inclusive UTC date',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-06',
    description: 'Inclusive UTC date',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  @NotBefore('from')
  to?: string;
}
