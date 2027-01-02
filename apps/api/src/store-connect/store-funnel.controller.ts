import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FunnelSpikeReport, StoreFunnelReport } from '@asobeast/shared';
import { StoreFunnelQueryDto } from './dto/store-funnel-query.dto';
import { StoreFunnelReportQueryDto } from './dto/store-funnel-report-query.dto';
import { FunnelSpikesService } from './funnel-spikes.service';
import { StoreFunnelService } from './store-funnel.service';

@ApiTags('store-connect')
@Controller('apps')
export class StoreFunnelController {
  constructor(
    private readonly funnel: StoreFunnelService,
    private readonly funnelSpikes: FunnelSpikesService,
  ) {}

  @Get(':id/funnel')
  @ApiOperation({
    summary:
      'Store impressions, page views, downloads and conversion of an app by market and window',
    description:
      'Reads the rows the connected store console reported: a zero filled daily series of the requested days with the total and the search share, and the 7, 14 and 28 day windows of complete days against the period before. The series covers the days between from and to, both included, or the given number of days ending on to, which is today by default; the windows and the pages always describe the newest complete days, whatever the period. reportedFrom is the first day the console reported for the app and is absent before the first report. A day is complete once it is three days old and the store has delivered it. reported is false on a day the console report of that scope holds no row for, so its zeros are a gap and not a drop; for one Google Play market that is a day without the country file. Answers connected false and empty series for a competitor, a store without an active connection, or an app the connected key does not report. 400 when to is after today, from is after to, from comes with days or the period exceeds 365 days.',
  })
  report(
    @Param('id') id: string,
    @Query() query: StoreFunnelReportQueryDto,
  ): Promise<StoreFunnelReport> {
    return this.funnel.report(id, query);
  }

  @Get(':id/funnel/spikes')
  @ApiOperation({
    summary: 'Spikes in the browse traffic and installs of an app by market',
    description:
      'Days on which browse traffic or installs jumped above their usual level, or a country saw its first activity in 90 days, from the rows the connected console reported. Only final days are judged. Answers connected false for an app the console does not report.',
  })
  spikes(
    @Param('id') id: string,
    @Query() query: StoreFunnelQueryDto,
  ): Promise<FunnelSpikeReport> {
    return this.funnelSpikes.report(id, query);
  }
}
