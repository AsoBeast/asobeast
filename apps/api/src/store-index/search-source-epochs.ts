import { STORES } from '@asobeast/shared';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Store } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProxyPoolConfig } from '../store-providers/egress/proxy-pool.config';
import { SearchEgress, searchSource } from '../store-providers/search-source';

const SEARCH_SOURCE_LOCK = 6_538_207;

export interface SearchSourceEpochRow {
  store: Store;
  source: string;
  firstSeenAt: Date;
}

@Injectable()
export class SearchSourceEpochs implements OnApplicationBootstrap {
  private readonly logger = new Logger(SearchSourceEpochs.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly proxyPool: ProxyPoolConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.record(new Date());
    } catch (error) {
      this.logger.warn(
        `could not record the search source of this start: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async record(now: Date): Promise<void> {
    const egress = this.egress();
    await this.prisma.withTransaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SEARCH_SOURCE_LOCK}::bigint)`;
      for (const store of STORES) {
        const source = searchSource(store, egress);
        const newest = await tx.searchSourceEpoch.findFirst({
          where: { store },
          orderBy: { firstSeenAt: 'desc' },
          select: { source: true },
        });
        if (newest?.source === source) continue;
        await tx.searchSourceEpoch.create({
          data: { store, source, firstSeenAt: now },
        });
      }
    });
  }

  history(): Promise<SearchSourceEpochRow[]> {
    return this.prisma.searchSourceEpoch.findMany({
      orderBy: [{ store: 'asc' }, { firstSeenAt: 'asc' }],
    });
  }

  private egress(): SearchEgress {
    return this.proxyPool.provider === 'none' ? 'direct' : 'proxy';
  }
}
