import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  CompetitorAnalysis,
  CompetitorDiscovery,
  CompetitorItem,
  CompetitorSuggestions,
  GAP_TOP,
  GAP_YOU_BELOW,
  ShelfPresence,
  THREAT_WINDOW_DAYS,
  THREAT_WITHIN,
  WINNABLE_COMPETITOR_FROM,
} from '@asobeast/shared';
import { SpendsStoreCapacity } from '../auth/decorators/spends-store-capacity.decorator';
import { OnDemandLimiter } from '../auth/on-demand.limiter';
import { CompetitorShelfPresenceService } from './competitor-shelf-presence.service';
import { CompetitorSuggestionsService } from './competitor-suggestions.service';
import { CompetitorsService } from './competitors.service';
import { AddCompetitorDto } from './dto/add-competitor.dto';
import { DiscoveryQueryDto } from './dto/discovery-query.dto';
import { StoreDeadlineInterceptor } from '../store-providers/store-deadline.interceptor';
import { QueuesWork } from '../redis/queues-work.decorator';

const ANALYSIS_DESCRIPTION = `Metadata of the app and each competitor, the three keyword gap lists (theyRankYouDont, youRankTheyDont, outranked), a position map, and four lists over the active tracked keywords of every market and the competitors that can be compared: keywordGaps (a competitor ranks within the top ${GAP_TOP} and the app is unranked or below ${GAP_YOU_BELOW}), winnable (a keyword gap where difficulty is below popularity or the best competitor ranks ${WINNABLE_COMPETITOR_FROM} or worse), threats (the app ranks within the top ${GAP_TOP} and a competitor is 1 to ${THREAT_WITHIN} positions below it and rose on its last check, or passed the app in the last ${THREAT_WINDOW_DAYS} days and is still ahead; checks older than yesterday UTC are left out) and lead (the app is ahead of every competitor that ranks). Rows are sorted by opportunity, then popularity. coverage says how many competitors could be compared in each market, so an empty list is not read as winning. Delisted competitors are left out of the four lists. Stored data only; no store request.`;

const SHELF_PRESENCE_DESCRIPTION = `Which of the app's tracked competitors list it in the You Might Also Like list of their App Store page. onPages is how many of those pages list the app and pagesRead how many were read at their latest capture, so the answer reads as on N of your competitors' pages and never as the whole store. Each page carries the place the app holds on that page on capturedOn, the day of the latest capture that read it, which is a guide and not a ranking, with firstSeenOn and lastSeenOn the first and last day the page listed it. A page not read at its latest capture has a null capturedOn. Delisted and Google Play competitors are left out, and a Google Play app is refused. Stored data only; no store request.`;

@ApiTags('competitors')
@Controller('apps/:id/competitors')
export class CompetitorsController {
  constructor(
    private readonly competitors: CompetitorsService,
    private readonly suggestions: CompetitorSuggestionsService,
    private readonly shelves: CompetitorShelfPresenceService,
    private readonly limiter: OnDemandLimiter,
  ) {}

  @Get('analysis')
  @ApiOperation({
    summary: 'Keyword gap and positioning analysis',
    description: ANALYSIS_DESCRIPTION,
  })
  analysis(@Param('id') id: string): Promise<CompetitorAnalysis> {
    return this.competitors.analysis(id);
  }

  @Get('shelf-presence')
  @ApiOperation({
    summary: "The competitors' pages that list the app",
    description: SHELF_PRESENCE_DESCRIPTION,
  })
  shelfPresence(@Param('id') id: string): Promise<ShelfPresence> {
    return this.shelves.shelfPresence(id);
  }

  @Get('discovery')
  @ApiOperation({ summary: 'Untracked apps recurring in your keyword results' })
  discovery(
    @Param('id') id: string,
    @Query() query: DiscoveryQueryDto,
  ): Promise<CompetitorDiscovery> {
    return this.competitors.discovery(id, query);
  }

  @Get('suggestions')
  @SpendsStoreCapacity()
  @UseInterceptors(StoreDeadlineInterceptor)
  @ApiOperation({
    summary: 'Suggest competitors from the keyword results and similar apps',
    description:
      "The untracked apps that recur in this app's own keyword results over the last 30 days, with how often and how high they rank, followed by the apps the store lists as similar, each with its icon, minus the app and its tracked competitors, at most ten. On Google Play a similar app is kept only when its title and description share at least half as many of the words and phrases in this app's title and short description as the closest similar app does, most shared first. The similar apps lookup reaches the store while you wait, answers within the store deadline and spends one store lookup of the hourly allowance; when the store fails or the allowance is spent the keyword result apps are still answered and similar reads unavailable. Answers 404 for a competitor or an unknown app.",
  })
  suggest(@Param('id') id: string): Promise<CompetitorSuggestions> {
    return this.suggestions.suggest(id, () =>
      this.limiter.consume('storeLookup'),
    );
  }

  @Post()
  @QueuesWork()
  @SpendsStoreCapacity()
  @ApiOperation({ summary: 'Add a competitor app from a store URL' })
  @UseInterceptors(StoreDeadlineInterceptor)
  @ApiUnprocessableEntityResponse({
    description:
      'The listing is not available on iPhone, so it cannot rank in the iPhone App Store search that asobeast reads',
  })
  add(
    @Param('id') id: string,
    @Body() dto: AddCompetitorDto,
  ): Promise<CompetitorItem> {
    return this.limiter.spendUnlessUnreached('addCompetitor', (spend) =>
      this.competitors.add(id, dto.url, spend),
    );
  }

  @Get()
  @ApiOperation({ summary: 'List competitors for an app' })
  list(@Param('id') id: string): Promise<CompetitorItem[]> {
    return this.competitors.list(id);
  }

  @Delete(':competitorId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a competitor from an app' })
  remove(
    @Param('id') id: string,
    @Param('competitorId') competitorId: string,
  ): Promise<void> {
    return this.competitors.remove(id, competitorId);
  }
}
