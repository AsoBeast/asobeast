import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsString,
} from 'class-validator';
import {
  QUERY_BOUNDS,
  type ReviewReplyBulkMarkRequest,
} from '@asobeast/shared';

const IDS = QUERY_BOUNDS.reviewBulkIds;

export class ReviewReplyBulkMarkDto implements ReviewReplyBulkMarkRequest {
  @ApiProperty({ type: [String], minItems: IDS.min, maxItems: IDS.max })
  @IsArray()
  @ArrayMinSize(IDS.min)
  @ArrayMaxSize(IDS.max)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  reviewIds!: string[];

  @ApiProperty()
  @IsBoolean()
  replied!: boolean;
}
