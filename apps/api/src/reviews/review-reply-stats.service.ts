import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ReviewReplyStats } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { type OwnAppsFilter, ownAppsWhere } from './own-review-apps';
import { readReplyStats } from './review-reply-stats';

const APP_ID = { id: true } satisfies Prisma.AppSelect;

@Injectable()
export class ReviewReplyStatsService {
  constructor(private readonly prisma: PrismaService) {}

  ofApp(appId: string, from?: Date): Promise<ReviewReplyStats> {
    return this.prisma.withTransaction(async (tx) => {
      const app = await tx.app.findFirst({
        where: { id: appId },
        select: APP_ID,
      });
      if (!app) throw new NotFoundException(`App ${appId} not found`);
      return readReplyStats(tx, [app.id], from);
    });
  }

  ofWorkspace(filter: OwnAppsFilter, from?: Date): Promise<ReviewReplyStats> {
    return this.prisma.withTransaction(async (tx) => {
      const apps = await tx.app.findMany({
        where: ownAppsWhere(filter),
        select: APP_ID,
      });
      const appIds = apps.map(({ id }) => id);
      return readReplyStats(tx, appIds, from);
    });
  }
}
