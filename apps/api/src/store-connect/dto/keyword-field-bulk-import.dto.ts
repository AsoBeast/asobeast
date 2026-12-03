import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  KEYWORD_FIELD_IMPORT_MAX_APPS,
  type KeywordFieldBulkImportRequest,
} from '@asobeast/shared';

const APP_ID_MAX_LENGTH = 64;

export class KeywordFieldBulkImportDto implements KeywordFieldBulkImportRequest {
  @ApiProperty({
    type: [String],
    minItems: 1,
    maxItems: KEYWORD_FIELD_IMPORT_MAX_APPS,
    description:
      'The App Store apps of the workspace whose keyword fields should follow App Store Connect',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(KEYWORD_FIELD_IMPORT_MAX_APPS)
  @ArrayUnique()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(APP_ID_MAX_LENGTH, { each: true })
  appIds!: string[];
}
