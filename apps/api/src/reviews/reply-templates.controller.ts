import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  ReviewReplyTemplate,
  ReviewReplyTemplateList,
} from '@asobeast/shared';
import { SessionOnly } from '../auth/decorators/session-only.decorator';
import { OwnerGuard } from '../auth/guards/owner.guard';
import { CreateReplyTemplateDto } from './dto/create-reply-template.dto';
import { UpdateReplyTemplateDto } from './dto/update-reply-template.dto';
import { ReplyTemplatesService } from './reply-templates.service';

@ApiTags('reviews')
@Controller('review-reply-templates')
export class ReplyTemplatesController {
  constructor(private readonly templates: ReplyTemplatesService) {}

  @Get()
  @ApiOperation({ summary: 'List the reply templates of the workspace' })
  list(): Promise<ReviewReplyTemplateList> {
    return this.templates.list();
  }

  @Post()
  @SessionOnly()
  @UseGuards(OwnerGuard)
  @ApiOperation({ summary: 'Add a reply template (owner only)' })
  create(@Body() dto: CreateReplyTemplateDto): Promise<ReviewReplyTemplate> {
    return this.templates.create(dto);
  }

  @Patch(':id')
  @SessionOnly()
  @UseGuards(OwnerGuard)
  @ApiOperation({ summary: 'Change a reply template (owner only)' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateReplyTemplateDto,
  ): Promise<ReviewReplyTemplate> {
    return this.templates.update(id, dto);
  }

  @Delete(':id')
  @SessionOnly()
  @UseGuards(OwnerGuard)
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a reply template (owner only)' })
  remove(@Param('id') id: string): Promise<void> {
    return this.templates.remove(id);
  }
}
