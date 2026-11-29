import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  AppDetail,
  AppGroupSummary,
  AppListItem,
  ListingMarket,
  MarketAvailabilityResult,
  SnapshotDiffResult,
} from '@asobeast/shared';
import { AppGroupsService } from './app-groups.service';
import { AppFoldersService } from './app-folders.service';
import { OnDemandLimiter } from '../auth/on-demand.limiter';
import { SpendsStoreCapacity } from '../auth/decorators/spends-store-capacity.decorator';
import { AppsService } from './apps.service';
import { AssignAppFolderDto } from './dto/assign-app-folder.dto';
import { ImportAppDto } from './dto/import-app.dto';
import { LinkAppDto } from './dto/link-app.dto';
import { ListingMarketQueryDto } from './dto/listing-market-query.dto';
import { ListingQueryDto } from './dto/listing-query.dto';
import { MarketAvailabilityQueryDto } from './dto/market-availability-query.dto';
import { StoreDeadlineInterceptor } from '../store-providers/store-deadline.interceptor';
import { QueuesWork } from '../redis/queues-work.decorator';

@ApiTags('apps')
@Controller('apps')
export class AppsController {
  constructor(
    private readonly apps: AppsService,
    private readonly groups: AppGroupsService,
    private readonly folders: AppFoldersService,
    private readonly limiter: OnDemandLimiter,
  ) {}

  @Post()
  @QueuesWork()
  @SpendsStoreCapacity()
  @ApiOperation({ summary: 'Import an app from a store URL' })
  @UseInterceptors(StoreDeadlineInterceptor)
  @ApiUnprocessableEntityResponse({
    description:
      'The listing is not available on iPhone, so it cannot rank in the iPhone App Store search that asobeast reads',
  })
  import(@Body() dto: ImportAppDto): Promise<AppDetail> {
    return this.limiter.spendUnlessUnreached('importApp', (spend) =>
      this.apps.importFromUrl(dto.url, dto.country, spend),
    );
  }

  @Get()
  @ApiOperation({ summary: 'List imported apps' })
  list(): Promise<AppListItem[]> {
    return this.apps.list();
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get an app with its latest snapshot and competitors',
  })
  detail(
    @Param('id') id: string,
    @Query() query: ListingQueryDto,
  ): Promise<AppDetail> {
    return this.apps.detail(id, query.country, query.localization);
  }

  @Get(':id/listing-markets')
  @ApiOperation({
    summary:
      'List the markets an app has a captured listing in, with the newest rating of each',
  })
  listingMarkets(@Param('id') id: string): Promise<ListingMarket[]> {
    return this.apps.listingMarkets(id);
  }

  @Get(':id/market-availability')
  @SpendsStoreCapacity()
  @UseInterceptors(StoreDeadlineInterceptor)
  @ApiOperation({
    summary: 'Probe whether an app is published in a storefront',
  })
  async marketAvailability(
    @Param('id') id: string,
    @Query() query: MarketAvailabilityQueryDto,
  ): Promise<MarketAvailabilityResult> {
    await this.limiter.consume('refresh');
    return this.apps.marketAvailability(id, query.country);
  }

  @Post(':id/refresh')
  @QueuesWork()
  @SpendsStoreCapacity()
  @UseInterceptors(StoreDeadlineInterceptor)
  @HttpCode(200)
  @ApiOperation({ summary: 'Refresh an app and return the snapshot diff' })
  refresh(
    @Param('id') id: string,
    @Query() query: ListingMarketQueryDto,
  ): Promise<SnapshotDiffResult> {
    return this.limiter.spendUnlessUnreached('refresh', (spend) =>
      this.apps.refreshApp(id, query.country, spend),
    );
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an app' })
  remove(@Param('id') id: string): Promise<void> {
    return this.apps.remove(id);
  }

  @Post(':id/link')
  @ApiOperation({
    summary: 'Link an app to its counterpart on the other store',
  })
  link(
    @Param('id') id: string,
    @Body() dto: LinkAppDto,
  ): Promise<AppGroupSummary> {
    return this.groups.linkApp(id, dto.appId);
  }

  @Delete(':id/link')
  @HttpCode(204)
  @ApiOperation({ summary: 'Unlink an app from its group' })
  unlink(@Param('id') id: string): Promise<void> {
    return this.groups.unlinkApp(id);
  }

  @Put(':id/folder')
  @ApiOperation({ summary: 'Assign an app to a folder' })
  assignFolder(
    @Param('id') id: string,
    @Body() dto: AssignAppFolderDto,
  ): Promise<AppDetail> {
    return this.folders.assignFolder(id, dto);
  }
}
