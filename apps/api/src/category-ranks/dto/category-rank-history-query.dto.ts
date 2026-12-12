import { IsOptional } from 'class-validator';
import { NotBefore } from '../../common/validation/not-before.decorator';
import { IsIsoDate } from '../../common/validation/iso-date.decorator';

export class CategoryRankHistoryQueryDto {
  @IsOptional()
  @IsIsoDate()
  from?: string;

  @IsOptional()
  @IsIsoDate()
  @NotBefore('from')
  to?: string;
}
