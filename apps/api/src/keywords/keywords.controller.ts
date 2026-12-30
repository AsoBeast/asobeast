import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  KeywordBreakdown,
  KeywordComparison,
  KeywordCountrySummary,
  KeywordFieldResult,
  KeywordFieldSummary,
  KeywordBulkResult,
  KeywordImportResult,
  KeywordSuggestion,
  SpiderEnqueueResult,
  SpiderStatus,
  TrackedKeywordItem,
} from '@asobeast/shared';
import { OnDemandLimiter } from '../auth/on-demand.limiter';
import { SpendsStoreCapacity } from '../auth/decorators/spends-store-capacity.decorator';
import { RateLimitClass } from '../auth/rate-limit/rate-class';
import { ReadOnlyEndpoint } from '../auth/read-access';
import { AddKeywordsDto } from './dto/add-keywords.dto';
import { CompareQueryDto } from './dto/compare-query.dto';
import { KeywordBulkDto } from './dto/keyword-bulk.dto';
import { KeywordFieldDto } from './dto/keyword-field.dto';
import { KeywordFieldQueryDto } from './dto/keyword-field-query.dto';
import { KeywordImportDto } from './dto/keyword-import.dto';
import { ListKeywordsQueryDto } from './dto/list-keywords-query.dto';
import { SpiderQueryDto, SpiderStartDto } from './dto/spider.dto';
import { SuggestionsQueryDto } from './dto/suggestions-query.dto';
import { UpdateKeywordDto } from './dto/update-keyword.dto';
import { KeywordBreakdownService } from './keyword-breakdown.service';
import { KeywordBulkService } from './keyword-bulk.service';
import { KeywordFieldService } from './keyword-field.service';
import { KeywordImportService } from './keyword-import.service';
import { KeywordSuggestionService } from './keyword-suggestion.service';
import { KeywordsService } from './keywords.service';
import { SpiderService } from './spider.service';
import { StoreDeadlineInterceptor } from '../store-providers/store-deadline.interceptor';
import { QueuesWork, whenBodyHas } from '../redis/queues-work.decorator';
import { LoadsKeywords } from '../keyword-load/loads-keywords.decorator';

@ApiTags('keywords')
@Controller('apps/:id')
export class KeywordsController {
  constructor(
    private readonly keywords: KeywordsService,
    private readonly fields: KeywordFieldService,
    private readonly keywordSuggestions: KeywordSuggestionService,
    private readonly spider: SpiderService,
    private readonly limiter: OnDemandLimiter,
    private readonly keywordImport: KeywordImportService,
    private readonly breakdowns: KeywordBreakdownService,
    private readonly bulkChanges: KeywordBulkService,
  ) {}

  @Get('keywords')
  @LoadsKeywords()
  @ApiOperation({
    summary: 'List tracked keywords for an app',
    description:
      "competitorsInTop10 is the number of distinct competitors of the app in the newest stored top 10 of the keyword, or null when the app has no competitor or the newest snapshot is older than yesterday UTC. trackedAt is when the app started tracking the keyword in that market. dropStreak is the number of consecutive checks, newest first, at which the position got worse (a larger number, or not found after a ranked position), 0 when the newest check did not fall, and null for a paused keyword or one whose newest check is older than yesterday UTC. uncovered is set on active keywords only and is true when no field of the listing of the keyword's market (title, subtitle and saved keyword field on the App Store, title and descriptions on Google Play) holds it, the same verdict as the metadata coverage table. On the App Store a keyword is not uncovered when each of its words is in the title, subtitle or keyword field of one localization the market reads, because App Store search matches words across those fields. matchedIn is present when a word of the keyword is found in the listing of the keyword's market: the keyword text split into runs, each marked with the strongest place that holds the word (title, subtitle, shortDescription or keywordField) and whether it matched exactly or only with accents ignored. It is absent when no word is found. The App Store judges title, subtitle and the saved keyword field of every localization the market reads; Google Play judges title and short description. keywordClass is ownBrand, competitorBrand or generic: the keyword holds the whole brand name of the app (the lead of its home title or of its title in the keyword's market, or its developer) or of a competitor, or the stored search page flagged it as a brand search. A keyword otherwise generic is competitorBrand when it holds every word of another keyword the app tracks in the same market whose class is competitorBrand. When the page shows most top results already target the phrase, the keyword is generic unless the brand flag is raised. keywordClassSource is owner when the owner set the class and detected otherwise. possibleBrand is true on a detected keyword that may be or hold the name of one of the first three apps of its newest stored search results: a generic word or phrase that is such a name, a longer generic keyword that holds one, or an ownBrand keyword that adds words to the app's own name and spells another developer's. A name that the title, subtitle or short description of the market shows does not count. It is absent otherwise: check whether it is another app's name before you use it in a listing, and set keywordClass to answer. lastRankedPosition is the newest position at which the app was found before the latest check when the latest check did not find it, and lastRankedOn is its UTC day; both are null when the latest check found the app, when none of the 60 newest checks did (older checks are not read), or when the keyword was never checked. previousPosition is only the position of the day before the latest check. recentPositions lists the checks of the 7 UTC days that end at the latest check, oldest first, each with its date and position (null when checked and not found); it is empty for a keyword never checked. topApps lists the first 3 apps of the newest stored search results of the keyword, with storeAppId, title, iconUrl, position and role (own for the app itself, competitor for one of its competitors, other for any other app), or null when no results were stored today or yesterday UTC. latestResultCount is how many apps the store listed for the latest search; 0 means the store lists no apps for this search, and null means the count was not recorded.",
  })
  list(
    @Param('id') id: string,
    @Query() query: ListKeywordsQueryDto,
  ): Promise<TrackedKeywordItem[]> {
    return this.keywords.listTracked(id, query.sort, query.country, {
      holdFacts: true,
      competitorFacts: true,
      coverageFacts: true,
      listingMarks: true,
      brandFacts: true,
      topApps: true,
    });
  }

  @Get('keyword-countries')
  @ApiOperation({ summary: 'List the markets an app tracks keywords in' })
  countries(@Param('id') id: string): Promise<KeywordCountrySummary[]> {
    return this.keywords.keywordCountries(id);
  }

  @Get('keywords/compare')
  @LoadsKeywords()
  @ApiOperation({
    summary: 'Compare keyword positions against competitors',
    description:
      'One row per active tracked keyword, in every market it is tracked in. you and each value of positions are the latest position, 1 based; null means the app was checked and not found within the captured depth. unchecked lists the ids of the apps, the app itself and its competitors, that have no recorded check for the keyword yet, so a null for such an id means not checked yet. It is empty when every app was checked.',
  })
  compare(
    @Param('id') id: string,
    @Query() query: CompareQueryDto,
  ): Promise<KeywordComparison> {
    return this.keywords.compare(id, query.onlyGaps);
  }

  @Get('keywords/:keywordId/breakdown')
  @ApiOperation({
    summary:
      'Show how the listing of an app and of each competitor matches one tracked keyword',
    description:
      'Reads stored data only and makes no store request. The app comes first, then every competitor. words are the distinct words of the keyword. Each listing is one localization the keyword market searches (localization and role are null on Google Play), judged field by field: phrase is the verdict of the metadata coverage table, a word match is exact, folded (found only with accents ignored, never counted) or none, and segments split the field text into matched and unmatched runs (null for a Google Play long description). placement is the strongest place the keyword reaches in one localization: a field holding the whole phrase, else split (every word across fields of that localization), else partial, else none; an app placement is the best of its listings, and words never combine across localizations. ranking null means never checked; position null means checked and not found within depth. resultCount only says whether the latest search listed no apps: 0 means the store lists no apps for this search, every other value repeats the depth of the same row, and null means the count was not recorded. listingCountry names the market whose listing was read, the home market when the keyword market has none. unread lists the localizations the market searches whose text has not been captured for that app; unread true on a field means the store page did not give its text, so the field is unknown rather than empty. rating comes from the listing read and names its market. insight is a rule of thumb set only on a competitor that ranks above the app while the app has been checked, and null when an unread field leaves nothing certain to say; standing.missingWords and foldedWords are empty for the same reason. Ignore a rule you do not know. standing.recentChange is the newest listing change of the market or keyword field save it reads, at most 28 days old.',
  })
  breakdown(
    @Param('id') id: string,
    @Param('keywordId') keywordId: string,
  ): Promise<KeywordBreakdown> {
    return this.breakdowns.breakdown(id, keywordId);
  }

  @Get('keywords/suggestions')
  @SpendsStoreCapacity()
  @UseInterceptors(StoreDeadlineInterceptor)
  @ApiOperation({
    summary:
      'Suggest keywords from metadata, the store, competitors, seasons or reviews',
  })
  suggestions(
    @Param('id') id: string,
    @Query() query: SuggestionsQueryDto,
  ): Promise<KeywordSuggestion[]> {
    return this.keywordSuggestions.suggest(
      id,
      query.strategy,
      query.limit,
      query.country,
      () => this.limiter.consume('suggestions'),
    );
  }

  @Get('keywords/spider')
  @ApiOperation({ summary: 'Aggregate suggest spider probes for a term' })
  spiderStatus(
    @Param('id') id: string,
    @Query() query: SpiderQueryDto,
  ): Promise<SpiderStatus> {
    return this.spider.spiderStatus(id, query.term, query.country);
  }

  @Post('keywords/spider')
  @QueuesWork()
  @SpendsStoreCapacity()
  @HttpCode(202)
  @ApiOperation({ summary: 'Enqueue suggest spider probes for a term' })
  startSpider(
    @Param('id') id: string,
    @Body() dto: SpiderStartDto,
  ): Promise<SpiderEnqueueResult> {
    return this.spider.startSpider(id, dto.term, dto.country, () =>
      this.limiter.consume('spider'),
    );
  }

  @Post('keywords')
  @LoadsKeywords()
  @QueuesWork()
  @ApiOperation({ summary: 'Add manual keywords' })
  add(
    @Param('id') id: string,
    @Body() dto: AddKeywordsDto,
  ): Promise<TrackedKeywordItem[]> {
    return this.keywords.addManual(id, dto.keywords, dto.country);
  }

  @Post('keywords/import/preview')
  @HttpCode(200)
  @ReadOnlyEndpoint()
  @RateLimitClass('read')
  @ApiOperation({
    summary: 'Preview a keyword import without writing',
    description:
      'Validates up to 500 rows and answers, for every row, whether an import would track it, resume it, skip it or refuse it, with the daily store requests the import would add and the keyword limit of the plan. Writes nothing and queues nothing. Rows without a country use the request country, which is a lower case storefront code, else the home market of the app. imported is always 0 and quota.used counts the keyword markets in use now.',
  })
  previewImport(
    @Param('id') id: string,
    @Body() dto: KeywordImportDto,
  ): Promise<KeywordImportResult> {
    return this.keywordImport.preview(id, dto);
  }

  @Post('keywords/import')
  @QueuesWork()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Import keywords with tags, notes and markets',
    description:
      'Tracks every row that is new or paused, up to 500 rows, in one transaction, with its tags and note, as manual keywords, and queues each new keyword for its first score. Rows that are invalid, duplicated, already tracked or over the plan keyword limit are reported per row and skipped. Rows that are already tracked are never modified. Answers 403 and writes nothing when another request took the remaining keyword slots first. summary and results report the plan the import ran, row by row. imported counts the keywords this request actually tracked or resumed, which is lower than new plus resume when another request tracked some of them in between. quota.used counts the keyword markets in use after the import.',
  })
  importKeywords(
    @Param('id') id: string,
    @Body() dto: KeywordImportDto,
  ): Promise<KeywordImportResult> {
    return this.keywordImport.import(id, dto);
  }

  @Patch('keywords/:keywordId')
  @LoadsKeywords()
  @QueuesWork(whenBodyHas('active', true))
  @ApiOperation({
    summary: 'Update a tracked keyword active flag or relevance',
    description:
      'Changes any of active, relevance, tags, note and keywordClass. keywordClass sets the class of the keyword to ownBrand, competitorBrand or generic whatever the detection says, and null goes back to the detected class. The answer carries keywordClass and keywordClassSource.',
  })
  update(
    @Param('id') id: string,
    @Param('keywordId') keywordId: string,
    @Body() dto: UpdateKeywordDto,
  ): Promise<TrackedKeywordItem> {
    return this.keywords.updateKeyword(id, keywordId, dto);
  }

  @Delete('keywords/:keywordId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Stop tracking a keyword' })
  remove(
    @Param('id') id: string,
    @Param('keywordId') keywordId: string,
  ): Promise<void> {
    return this.keywords.remove(id, keywordId);
  }

  @Post('keywords/bulk')
  @QueuesWork(whenBodyHas('action', 'resume'))
  @HttpCode(200)
  @ApiOperation({
    summary: 'Pause, resume, untrack or tag many tracked keywords',
    description:
      'Applies one action to up to 500 keyword ids of the app in one write request. pause and resume change the active flag, untrack stops tracking and keeps the ranking history rules of a single removal. tag adds the tag named in the tag field to every keyword that does not have it, up to 8 tags a keyword, and untag removes it; the other tags of a keyword stay as they are. changed counts the rows this request changed, unchanged the tracked rows already in the requested state or, for tag, already at 8 tags, and missing the ids the app does not track. A resume is all or nothing: it answers 403 with the plan keyword limit and writes nothing when it would pass the limit, and a resumed keyword is checked for its first position within minutes like a new one.',
  })
  bulk(
    @Param('id') id: string,
    @Body() dto: KeywordBulkDto,
  ): Promise<KeywordBulkResult> {
    return this.bulkChanges.apply(id, dto);
  }

  @Get('keyword-field')
  @ApiOperation({
    summary: 'Read a stored iOS keyword field',
    description:
      'Returns the keyword field of one App Store localization: phrases is the field as saved, in order, and tracked is those of its phrases tracked and active in country. Without a query it reads the home localization, the one the home listing is written in, which may be a localization the home storefront does not list. duplicatesRemoved is always 0 because a read discards nothing.',
  })
  keywordField(
    @Param('id') id: string,
    @Query() query: KeywordFieldQueryDto,
  ): Promise<KeywordFieldResult> {
    return this.fields.getKeywordField(id, query);
  }

  @Get('keyword-fields')
  @ApiOperation({
    summary: 'List the stored iOS keyword fields',
    description:
      'Returns every saved keyword field of the app, one per App Store localization, with the markets of the app that read it.',
  })
  keywordFields(@Param('id') id: string): Promise<KeywordFieldSummary[]> {
    return this.fields.list(id);
  }

  @Put('keyword-field')
  @QueuesWork()
  @ApiOperation({
    summary: 'Set an iOS keyword field',
    description:
      "Replaces the keyword field of one App Store localization with the normalized, deduplicated phrases of text, tracks them in country, and returns the stored field. Without a query it sets the home localization, the one the home listing is written in. Answers 400 when the storefront does not read the localization, unless it is the app's home localization and country is its home storefront, or when the phrases joined with commas run past 100 characters, the way App Store Connect counts the field. A phrase removed from the field stops being tracked as a keyword field phrase in every market that reads the localization. Answers 409 when the field is imported from App Store Connect. Saves to one app are written one at a time, so the last save wins.",
  })
  setKeywordField(
    @Param('id') id: string,
    @Query() query: KeywordFieldQueryDto,
    @Body() dto: KeywordFieldDto,
  ): Promise<KeywordFieldResult> {
    return this.fields.setKeywordField(id, dto.text, query);
  }
}
