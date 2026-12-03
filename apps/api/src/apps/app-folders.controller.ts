import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppFolder } from '@asobeast/shared';
import { AppFoldersService } from './app-folders.service';
import { CreateAppFolderDto } from './dto/create-app-folder.dto';
import { UpdateAppFolderDto } from './dto/update-app-folder.dto';

@ApiTags('app-folders')
@Controller('app-folders')
export class AppFoldersController {
  constructor(private readonly folders: AppFoldersService) {}

  @Get()
  @ApiOperation({ summary: 'List workspace app folders' })
  list(): Promise<AppFolder[]> {
    return this.folders.list();
  }

  @Post()
  @ApiOperation({ summary: 'Create an app folder' })
  create(@Body() dto: CreateAppFolderDto): Promise<AppFolder> {
    return this.folders.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename an app folder' })
  rename(
    @Param('id') id: string,
    @Body() dto: UpdateAppFolderDto,
  ): Promise<AppFolder> {
    return this.folders.rename(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an app folder' })
  delete(@Param('id') id: string): Promise<void> {
    return this.folders.delete(id);
  }
}
