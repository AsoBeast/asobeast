import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AppSummary,
  RankDistributionHistory,
  RankingsComparison,
  RatingsHistory,
  VisibilityHistory,
} from '@asobeast/shared';
import { AnalyticsService } from './analytics.service';
import { RankingsComparisonService } from './rankings-comparison.service';
import { MarketHistoryQueryDto } from './dto/market-history-query.dto';
import { RankingsCompareQueryDto } from './dto/rankings-compare-query.dto';
import { KeywordMarketQueryDto } from './dto/keyword-market-query.dto';
import { VisibilityCompareQueryDto } from './dto/visibility-compare-query.dto';
import { VisibilityHistoryQueryDto } from './dto/visibility-history-query.dto';

@ApiTags('analytics')
@Controller('apps')
export class AnalyticsController {
  constructor(
    private readonly analytics: AnalyticsService,
    private readonly comparison: RankingsComparisonService,
  ) {}

  @Get(':id/summary')
  @ApiOperation({
    summary: 'Dashboard summary for an app',
    description:
      'Visibility, rank distribution, movers, coverage and counts of the app, for every market or one, with shareOfVoice: the visibility of the app as a percentage of the summed visibility of the app and the tracked competitors checked on the same day, over the same keywords, and the 7 day change; the reason is named when there is none. discoveries counts the keywords the app could rank for that it does not track, and how many of them it already ranks for; see keyword discovery.',
  })
  getSummary(
    @Param('id') id: string,
    @Query() query: KeywordMarketQueryDto,
  ): Promise<AppSummary> {
    return this.analytics.summary(id, query.country);
  }

  @Get(':id/visibility-history')
  @ApiOperation({
    summary: 'Visibility score history series for an app',
    description:
      "Daily visibility of the app over a date window, for every market or one. compare=competitors also answers shareOfVoice, the app's visibility as a percentage of the summed visibility of the app and the tracked competitors checked that day, with the number of competitors counted on each day.",
  })
  getVisibilityHistory(
    @Param('id') id: string,
    @Query() query: VisibilityCompareQueryDto,
  ): Promise<VisibilityHistory> {
    return this.analytics.history(id, query);
  }

  @Get(':id/rank-distribution-history')
  @ApiOperation({ summary: 'Rank distribution history bands for an app' })
  getRankDistributionHistory(
    @Param('id') id: string,
    @Query() query: MarketHistoryQueryDto,
  ): Promise<RankDistributionHistory> {
    return this.analytics.rankDistributionHistory(id, query);
  }

  @Get(':id/rankings/compare')
  @ApiOperation({
    summary: 'Compare the rankings of an app on two days',
    description:
      "The active tracked keywords of the app, for every market or one, read on two days. from and to are UTC dates; each resolves to the app's newest check day on or before it and is answered as day beside the requested date. to defaults to the latest check, or to from when from is later, and from to 30 days earlier, or to the oldest check when the app is younger. The from side reads each keyword's check of that day, else the day after, else the day before; the to side the check of that day, else the day before. A keyword tracked after the from day without a check near it is new and counted on the to side only; a keyword without a check near a day is unchecked on that side and left out of its distribution. Four lists name the keywords that entered and left the top 10, started ranking and stopped ranking, with both positions. The own listing changes of the market (the home listing without country) and the annotations of the market between the two days come with it, and checkDays lists the check days of the last 365 days, newest first. 400 when from is after to or the span exceeds 365 days.",
  })
  compareRankings(
    @Param('id') id: string,
    @Query() query: RankingsCompareQueryDto,
  ): Promise<RankingsComparison> {
    return this.comparison.compare(id, query);
  }

  @Get(':id/ratings-history')
  @ApiOperation({ summary: 'Ratings average and count history for an app' })
  getRatingsHistory(
    @Param('id') id: string,
    @Query() query: VisibilityHistoryQueryDto,
  ): Promise<RatingsHistory> {
    return this.analytics.ratingsHistory(id, query);
  }
}
