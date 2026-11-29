import { ApiPropertyOptional } from '@nestjs/swagger';
import { AssignAppFolderRequest } from '@asobeast/shared';
import { IsString, ValidateIf } from 'class-validator';

export class AssignAppFolderDto implements AssignAppFolderRequest {
  @ApiPropertyOptional({
    example: 'clx0abcd1234',
    nullable: true,
    type: String,
  })
  @ValidateIf((_, value) => value !== null)
  @IsString()
  folderId!: string | null;
}
