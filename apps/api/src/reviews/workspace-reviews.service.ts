import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { WorkspaceReviewApp, WorkspaceReviewList } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspaceReviewsQueryDto } from './dto/workspace-reviews-query.dto';
import {
  decodeReviewCursor,
  encodeReviewCursor,
  ReviewCursor,
  reviewsAfter,
} from './review-cursor';
import { toReviewItem } from './review-item.mapper';
import {
  replyStatesWhere,
  reviewOrder,
  reviewScopeWhere,
} from './review-list-query';
import { WITH_POSTER } from './review-reply.mapper';
import { countReviewStates, NO_REVIEW_COUNTS } from './review-state-counts';

const REVIEW_APP = {
  id: true,
  name: true,
  iconUrl: true,
  store: true,
  storeAppId: true,
  country: true,
} satisfies Prisma.AppSelect;

const scopeOf = ({ score, from }: WorkspaceReviewsQueryDto) => ({
  score,
  from: from === undefined ? undefined : new Date(from),
});

@Injectable()
export class WorkspaceReviewsService {
  constructor(private readonly prisma: PrismaService) {}

  list(query: WorkspaceReviewsQueryDto): Promise<WorkspaceReviewList> {
    const cursor = this.cursorOf(query.cursor);
    return this.prisma.withTransaction(async (tx) => {
      const apps = await this.ownApps(tx, query);
      if (apps.size === 0) {
        return { reviews: [], nextCursor: null, counts: NO_REVIEW_COUNTS };
      }
      const [page, counts] = await Promise.all([
        this.page(tx, apps, query, cursor),
        countReviewStates(tx, { appIds: [...apps.keys()], ...scopeOf(query) }),
      ]);
      return { ...page, counts };
    });
  }

  private async ownApps(
    tx: Prisma.TransactionClient,
    { appId, store, folderId }: WorkspaceReviewsQueryDto,
  ): Promise<Map<string, WorkspaceReviewApp>> {
    const apps = await tx.app.findMany({
      where: {
        isCompetitor: false,
        ...(appId?.length ? { id: { in: appId } } : {}),
        ...(store ? { store } : {}),
        ...(folderId ? { folderId } : {}),
      },
      select: REVIEW_APP,
    });
    return new Map(apps.map((app) => [app.id, app]));
  }

  private async page(
    tx: Prisma.TransactionClient,
    apps: Map<string, WorkspaceReviewApp>,
    query: WorkspaceReviewsQueryDto,
    cursor: ReviewCursor | null,
  ): Promise<Pick<WorkspaceReviewList, 'reviews' | 'nextCursor'>> {
    const rows = await tx.review.findMany({
      where: {
        AND: [
          reviewScopeWhere({ in: [...apps.keys()] }, scopeOf(query)),
          replyStatesWhere(
            query.replyState ?? [],
            this.prisma.review.fields.repliedAt,
          ),
          cursor ? reviewsAfter(query.sort, cursor) : {},
        ],
      },
      orderBy: reviewOrder(query.sort),
      take: query.limit + 1,
      include: { reply: { include: WITH_POSTER } },
    });
    const listed = rows.slice(0, query.limit);
    const last = listed.at(-1);
    return {
      reviews: listed.flatMap((review) => {
        const app = apps.get(review.appId);
        return app ? [{ ...toReviewItem(review), app }] : [];
      }),
      nextCursor:
        last && rows.length > query.limit ? encodeReviewCursor(last) : null,
    };
  }

  private cursorOf(value: string | undefined): ReviewCursor | null {
    if (value === undefined) return null;
    const cursor = decodeReviewCursor(value);
    if (!cursor) throw new BadRequestException('cursor is not valid');
    return cursor;
  }
}
