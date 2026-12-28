import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CoveragePreviewResult } from '@asobeast/shared';
import { RateLimitClass } from '../auth/rate-limit/rate-class';
import { ReadOnlyEndpoint } from '../auth/read-access';
import { CoveragePreviewDto } from '../metadata/dto/coverage-preview.dto';
import { DraftActionsService } from './draft-actions.service';
import { LoadsKeywords } from '../keyword-load/loads-keywords.decorator';

@ApiTags('metadata')
@Controller('apps/:id/metadata')
export class MetadataDraftController {
  constructor(private readonly drafts: DraftActionsService) {}

  @Post('coverage-preview')
  @LoadsKeywords()
  @HttpCode(200)
  @ReadOnlyEndpoint()
  @RateLimitClass('read')
  @ApiOperation({
    operationId: 'MetadataController_coveragePreview',
    summary: 'Preview the keywords a draft listing would cover',
    description:
      'Takes a draft of one listing: an App Store localization (title, subtitle, keyword field, description) or a Google Play market (title, short description, description). A field left out keeps its live value. Answers, for every active tracked keyword of the markets that read that listing, the live and the drafted coverage verdict judged as the coverage table judges them, the change between them, the lint of the drafted fields and the words the draft wastes. Markets that read the localization but are still judged on the home listing are named in waitingMarkets. Optional actions lists the listing actions of the Action Center (keyword.add_uncovered, keyword.push_to_top10 and metadata.fix_lint) the draft would resolve, open or hold, each with the id of the stored action when one exists; rank, review and conversion actions are not previewed, and actions is left out when the preview cannot run. Writes nothing, queues nothing and calls no store. Answers 400 for a competitor app, for a field the store does not have and for a localization on Google Play, and 404 for a missing app.',
  })
  coveragePreview(
    @Param('id') id: string,
    @Body() dto: CoveragePreviewDto,
  ): Promise<CoveragePreviewResult> {
    return this.drafts.preview(id, dto);
  }
}
