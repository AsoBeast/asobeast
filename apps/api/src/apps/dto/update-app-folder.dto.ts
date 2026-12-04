import { ApiProperty } from '@nestjs/swagger';
import { UpdateAppFolderRequest } from '@asobeast/shared';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class UpdateAppFolderDto implements UpdateAppFolderRequest {
  @ApiProperty({ example: 'Productivity' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;
}
