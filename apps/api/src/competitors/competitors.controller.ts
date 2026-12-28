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
  CompetitorsSinceYesterday,
  CompetitorSuggestions,
  GAP_TOP,
  GAP_YOU_BELOW,
  SERP_DEPTH,
  ShelfPresence,
  THREAT_WINDOW_DAYS,
  THREAT_WITHIN,
  WINNABLE_COMPETITOR_FROM,
} from '@asobeast/shared';
import { SpendsStoreCapacity } from '../auth/decorators/spends-store-capacity.decorator';
import { OnDemandLimiter } from '../auth/on-demand.limiter';
import { CompetitorMovesService } from './competitor-moves.service';
import {
  COMPETITOR_RATING_SPIKE_BASELINE_DAYS,
  COMPETITOR_RATING_SPIKE_FACTOR,
  COMPETITOR_RATING_SPIKE_MIN,
} from './competitor-rating-spike';
import { CompetitorShelfPresenceService } from './competitor-shelf-presence.service';
import { CompetitorSuggestionsService } from './competitor-suggestions.service';
import { CompetitorsService } from './competitors.service';
import { AddCompetitorDto } from './dto/add-competitor.dto';
import { DiscoveryQueryDto } from './dto/discovery-query.dto';
import { StoreDeadlineInterceptor } from '../store-providers/store-deadline.interceptor';
import { QueuesWork } from '../redis/queues-work.decorator';
import { LoadsKeywords } from '../keyword-load/loads-keywords.decorator';

const ANALYSIS_DESCRIPTION = `Metadata of the app and each competitor, the three keyword gap lists (theyRankYouDont, youRankTheyDont, outranked), a position map, where checked is false for an app that has no check of a tracked keyword yet, so its visibility of 0 is not a result, and four lists over the active tracked keywords of every market and the competitors that can be compared: keywordGaps (a competitor ranks within the top ${GAP_TOP} and the app is unranked or below ${GAP_YOU_BELOW}), winnable (a keyword gap where difficulty is below popularity or the best competitor ranks ${WINNABLE_COMPETITOR_FROM} or worse), threats (the app ranks within the top ${GAP_TOP} and a competitor is 1 to ${THREAT_WITHIN} positions below it and rose on its last check, or passed the app in the last ${THREAT_WINDOW_DAYS} days and is still ahead; checks older than yesterday UTC are left out) and lead (the app is ahead of every competitor that ranks). Rows are sorted by opportunity, then popularity. coverage says how many competitors could be compared in each market, so an empty list is not read as winning. Delisted competitors are left out of the four lists. Stored data only; no store request.`;

const SHELF_PRESENCE_DESCRIPTION = `Which of the app's tracked competitors list it in the You Might Also Like list of their App Store page. onPages is how many of those pages list the app and pagesRead how many were read at their latest capture, so the answer reads as on N of your competitors' pages and never as the whole store. Each page carries the place the app holds on that page on capturedOn, the day of the page's newest read, which is a guide and not a ranking, with firstSeenOn and lastSeenOn the first and last day the page listed it. A page whose latest capture did not read it has a null capturedOn. Delisted and Google Play competitors are left out, and a Google Play app is refused. Stored data only; no store request.`;

const SINCE_YESTERDAY_DESCRIPTION = [
  'What each tracked competitor of the app did yesterday or today UTC, from stored data only; no store request.',
  '',
  'Kinds:',
  '- delisted: the competitor left the store, and nothing else is reported for it.',
  '- version: the newest home version change.',
  `- ratingSpike: a day that gained at least ${COMPETITOR_RATING_SPIKE_MIN} ratings, ${COMPETITOR_RATING_SPIKE_FACTOR} times the median daily gain of the ${COMPETITOR_RATING_SPIKE_BASELINE_DAYS} days before and more than any of them; usual is that median and may be 0.`,
  `- overtook: the competitor passed the app on an active tracked keyword where the app ranked within the top ${GAP_TOP}.`,
  `- enteredTopTen and leftTopTen: the competitor entered or left the top ${SERP_DEPTH} on an active tracked keyword; an entry needs the two checks before it outside, unless it was checked only once before, and an exit needs two checks outside.`,
  '',
  "One rank move per competitor and keyword. A null position is not found within depth, and a resultCount of 0 means the store listed no apps. Moves are ordered by kind, then newest first, then by the competitor's order (oldest added first), then by keyword text and country. kind may gain values in later versions; skip one you do not know. A competitor's own id answers no moves.",
].join('\n');

@ApiTags('competitors')
@Controller('apps/:id/competitors')
export class CompetitorsController {
  constructor(
    private readonly competitors: CompetitorsService,
    private readonly suggestions: CompetitorSuggestionsService,
    private readonly shelves: CompetitorShelfPresenceService,
    private readonly moves: CompetitorMovesService,
    private readonly limiter: OnDemandLimiter,
  ) {}

  @Get('analysis')
  @LoadsKeywords()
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

  @Get('since-yesterday')
  @LoadsKeywords()
  @ApiOperation({
    summary: 'What competitors did since yesterday',
    description: SINCE_YESTERDAY_DESCRIPTION,
  })
  sinceYesterday(@Param('id') id: string): Promise<CompetitorsSinceYesterday> {
    return this.moves.sinceYesterday(id);
  }

  @Get('discovery')
  @LoadsKeywords()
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
