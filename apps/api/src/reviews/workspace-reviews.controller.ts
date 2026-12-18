import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { WorkspaceReviewList } from '@asobeast/shared';
import { WorkspaceReviewsQueryDto } from './dto/workspace-reviews-query.dto';
import { WorkspaceReviewsService } from './workspace-reviews.service';

@ApiTags('reviews')
@Controller('reviews')
export class WorkspaceReviewsController {
  constructor(private readonly reviews: WorkspaceReviewsService) {}

  @Get()
  @ApiOperation({
    summary:
      'Reviews of every app in the workspace, with counts per reply state',
  })
  list(@Query() query: WorkspaceReviewsQueryDto): Promise<WorkspaceReviewList> {
    return this.reviews.list(query);
  }
}
