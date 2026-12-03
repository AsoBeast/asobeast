import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';
import {
  CHANGE_FIELDS,
  CHANGE_OWNERS,
  COUNTRY_PATTERN,
  ChangeField,
  ChangeOwner,
  ChangeTimelineFilter,
  QUERY_BOUNDS,
} from '@asobeast/shared';
import { commaList } from '../../common/comma-list';

export class ChangeTimelineQueryDto implements ChangeTimelineFilter {
  @ApiPropertyOptional({ type: 'integer' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(QUERY_BOUNDS.changeTimelineDays.min)
  @Max(QUERY_BOUNDS.changeTimelineDays.max)
  days: number = QUERY_BOUNDS.changeTimelineDays.default;

  @ApiPropertyOptional({
    example: 'de',
    pattern: COUNTRY_PATTERN.source,
    description:
      'List the changes of the listings in this storefront. Omitted means the home storefront.',
  })
  @IsOptional()
  @Matches(COUNTRY_PATTERN)
  country?: string;

  @ApiPropertyOptional({
    enum: CHANGE_OWNERS,
    description:
      'Whose changes to list. Omitted means the app and its competitors.',
  })
  @IsOptional()
  @IsIn(CHANGE_OWNERS)
  owner?: ChangeOwner;

  @ApiPropertyOptional({
    enum: CHANGE_FIELDS,
    isArray: true,
    description:
      'List only these changed fields, comma separated. The newest 200 matching changes are answered.',
  })
  @IsOptional()
  @Transform(commaList)
  @IsArray()
  @IsIn(CHANGE_FIELDS, { each: true })
  fields?: ChangeField[];
}
