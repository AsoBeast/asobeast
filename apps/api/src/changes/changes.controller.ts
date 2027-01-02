import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ChangeImpactReport,
  ChangeTextComparison,
  ChangeTimeline,
} from '@asobeast/shared';
import { ChangeImpactService } from './change-impact.service';
import { ChangesService } from './changes.service';
import { ChangeImpactQueryDto } from './dto/change-impact-query.dto';
import { ChangeTimelineQueryDto } from './dto/change-timeline-query.dto';
import { LoadsKeywords } from '../keyword-load/loads-keywords.decorator';

@ApiTags('changes')
@Controller('apps/:id/changes')
export class ChangesController {
  constructor(
    private readonly changes: ChangesService,
    private readonly changeImpact: ChangeImpactService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Metadata change timeline for an app and its competitors',
  })
  timeline(
    @Param('id') id: string,
    @Query() query: ChangeTimelineQueryDto,
  ): Promise<ChangeTimeline> {
    return this.changes.timeline(id, query.days, query.country, query);
  }

  @Get('impact')
  @LoadsKeywords()
  @ApiOperation({
    summary:
      'Keyword position and visibility movement after each change to an app listing',
  })
  impact(
    @Param('id') id: string,
    @Query() query: ChangeImpactQueryDto,
  ): Promise<ChangeImpactReport> {
    return this.changeImpact.report(id, query.days, query.country);
  }

  @Get(':eventId/text')
  @ApiOperation({
    summary:
      'Stored before and after text of a description or short description change',
  })
  text(
    @Param('id') id: string,
    @Param('eventId') eventId: string,
  ): Promise<ChangeTextComparison> {
    return this.changes.text(id, eventId);
  }
}
