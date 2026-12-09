import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PeerComparison, QUERY_BOUNDS } from '@asobeast/shared';
import { Store } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SearchSourceEpochs } from '../store-index/search-source-epochs';
import { searchChangeDays } from '../store-index/store-index-calendar';
import { assertRange } from './date-range';
import { addDays, DAY_MS, startOfUtcDay, toDateKey, utcToday } from './days';
import { PeerComparisonQueryDto } from './dto/peer-comparison-query.dto';
import { comparePeers, PeerComparisonFigures } from './peer-comparison';
import {
  PeerComparisonReader,
  PeerListing,
  TrackedCompetitor,
} from './peer-comparison.reader';
import { leadOf, PAIR_MAX_GAP_DAYS } from './peer-presence';
import { selectPeers } from './peer-selection';

interface PeerWindow {
  country: string;
  from: Date;
  to: Date;
  days: Date[];
}

interface Context {
  window: PeerWindow;
  listings: ReadonlyMap<string, PeerListing>;
  competitors: ReadonlyMap<string, TrackedCompetitor>;
  searchChanges: string[];
}

const daysBetween = (from: Date, to: Date): Date[] =>
  Array.from(
    { length: Math.round((to.getTime() - from.getTime()) / DAY_MS) + 1 },
    (_, offset) => addDays(from, offset),
  );

function toContract(
  figures: PeerComparisonFigures,
  { window, listings, competitors, searchChanges }: Context,
): PeerComparison {
  return {
    country: window.country,
    from: toDateKey(window.from),
    to: toDateKey(window.to),
    status: figures.status,
    keywords: figures.tracked,
    live: figures.live,
    own: figures.own,
    pool: figures.pool,
    fellLikeYou: figures.fellLikeYou,
    peers: figures.peers.map((peer) => {
      const listing = listings.get(peer.storeAppId);
      const competitor = competitors.get(peer.storeAppId);
      return {
        storeAppId: peer.storeAppId,
        title: listing?.title ?? competitor?.name ?? null,
        iconUrl: listing?.iconUrl ?? competitor?.iconUrl ?? null,
        competitorId: competitor?.id ?? null,
        sameDeveloper: peer.sameDeveloper,
        pooled: peer.pooled,
        keywords: peer.overlap,
        share: peer.share,
        change: peer.change,
      };
    }),
    days: figures.days,
    searchChanges: searchChanges.filter((day) =>
      figures.days.some(({ date }) => date === day),
    ),
  };
}

function sameDeveloperAs(
  ownStoreAppId: string,
  developer: string | null,
  listings: ReadonlyMap<string, PeerListing>,
): Set<string> {
  if (developer === null) return new Set();
  return new Set(
    [...listings.values()]
      .filter((listing) => listing.storeAppId !== ownStoreAppId)
      .filter((listing) => listing.developer === developer)
      .map(({ storeAppId }) => storeAppId),
  );
}

@Injectable()
export class PeerComparisonService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reader: PeerComparisonReader,
    private readonly epochs: SearchSourceEpochs,
  ) {}

  async compare(
    appId: string,
    query: PeerComparisonQueryDto,
  ): Promise<PeerComparison> {
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: {
        id: true,
        store: true,
        storeAppId: true,
        country: true,
        primaryAppId: true,
      },
    });
    if (!app) throw new NotFoundException(`App ${appId} not found`);
    if (app.primaryAppId !== null) {
      throw new BadRequestException(
        'Peer comparison reads a primary app: ask for its primary app, which lists this competitor among its peers',
      );
    }
    const window = this.windowOf(query, app.country);
    const inputs = await this.reader.read(
      { id: app.id, storeAppId: app.storeAppId },
      window.country,
      window.from,
      window.to,
    );
    const keys = window.days.map(toDateKey);
    const peers = selectPeers(inputs.keywords, keys, app.storeAppId, [
      ...inputs.competitors.keys(),
    ]);
    const [listings, searchChanges] = await Promise.all([
      this.reader.listings(
        [app.storeAppId, ...peers.map(({ storeAppId }) => storeAppId)],
        inputs.keywordIds,
        leadOf(window.from),
        window.to,
      ),
      this.searchChanges(app.store, window.days),
    ]);
    const developer = await this.ownDeveloper(
      app.storeAppId,
      listings,
      window.to,
    );
    const figures = comparePeers({
      ownStoreAppId: app.storeAppId,
      tracked: inputs.tracked,
      keywords: inputs.keywords,
      days: keys,
      peers,
      sameDeveloper: sameDeveloperAs(app.storeAppId, developer, listings),
    });
    return toContract(figures, {
      window,
      listings,
      competitors: inputs.competitors,
      searchChanges,
    });
  }

  private windowOf(query: PeerComparisonQueryDto, home: string): PeerWindow {
    const to = query.to ? startOfUtcDay(new Date(query.to)) : utcToday();
    const from = query.from
      ? startOfUtcDay(new Date(query.from))
      : addDays(to, -QUERY_BOUNDS.peerComparisonDays.default);
    if (from > to) throw new BadRequestException('from must not be after to');
    assertRange(from, to, QUERY_BOUNDS.peerComparisonDays.max);
    return {
      country: query.country ?? home,
      from,
      to,
      days: daysBetween(from, to),
    };
  }

  private async ownDeveloper(
    storeAppId: string,
    listings: ReadonlyMap<string, PeerListing>,
    to: Date,
  ): Promise<string | null> {
    return (
      listings.get(storeAppId)?.developer ??
      (await this.reader.developerOf(storeAppId, to))
    );
  }

  private async searchChanges(store: Store, days: Date[]): Promise<string[]> {
    const epochs = (await this.epochs.history()).filter(
      (epoch) => epoch.store === store,
    );
    return searchChangeDays(epochs, days, PAIR_MAX_GAP_DAYS).map(toDateKey);
  }
}
