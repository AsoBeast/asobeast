import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspaceReviewsQueryDto } from './dto/workspace-reviews-query.dto';
import { WorkspaceReviewsService } from './workspace-reviews.service';

describe('WorkspaceReviewsService', () => {
  const tx = {
    app: { findMany: jest.fn() },
    review: { findMany: jest.fn() },
    $queryRaw: jest.fn(),
  };
  const service = new WorkspaceReviewsService({
    withTransaction: (run: (client: typeof tx) => Promise<unknown>) => run(tx),
  } as unknown as PrismaService);

  beforeEach(() => jest.clearAllMocks());

  const queryOf = (query: Partial<WorkspaceReviewsQueryDto>) =>
    Object.assign(new WorkspaceReviewsQueryDto(), query);

  it('refuses a cursor it did not write before any read', async () => {
    await expect(async () =>
      service.list(queryOf({ cursor: 'abc' })),
    ).rejects.toThrow(new BadRequestException('cursor is not valid'));

    expect(tx.app.findMany).not.toHaveBeenCalled();
    expect(tx.review.findMany).not.toHaveBeenCalled();
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('reads no review when no app matches', async () => {
    tx.app.findMany.mockResolvedValue([]);

    await expect(
      service.list(queryOf({ appId: ['missing'] })),
    ).resolves.toEqual({
      reviews: [],
      nextCursor: null,
      counts: { needsReply: 0, drafted: 0, replied: 0, updated: 0 },
    });

    expect(tx.review.findMany).not.toHaveBeenCalled();
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });
});
