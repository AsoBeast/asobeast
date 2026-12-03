import { ApiProperty } from '@nestjs/swagger';
import { CreateAppFolderRequest } from '@asobeast/shared';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateAppFolderDto implements CreateAppFolderRequest {
  @ApiProperty({ example: 'Utilities' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;
}
