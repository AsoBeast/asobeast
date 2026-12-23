import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Store } from '@prisma/client';
import type { ReviewReplyPatchRequest } from '@asobeast/shared';
import type { WorkspaceContext } from '../common/tenancy/workspace-context';
import type { PrismaService } from '../prisma/prisma.service';
import { ReviewRepliesService } from './review-replies.service';
import { KeptReplyChangedError } from './kept-reply-changed.error';
import type { ReviewsService } from './reviews.service';
import { WITH_POSTER } from './review-reply.mapper';

const NOW = new Date('2026-10-15T12:00:00.000Z');

const withNullMark = (body: Record<string, unknown>) =>
  body as unknown as ReviewReplyPatchRequest;

const buildService = (
  options: {
    store?: Store;
    app?: boolean;
    review?: boolean;
    existingText?: string;
    guidelines?: string | null;
    deleted?: number;
  } = {},
) => {
  const upsert = jest
    .fn<Promise<unknown>, [Record<string, Record<string, unknown>>]>()
    .mockImplementation((args) =>
      Promise.resolve({
        reviewId: 'rev-1',
        appId: 'app-1',
        workspaceId: 'ws_1',
        text: 'Thanks!',
        tone: null,
        model: null,
        generatedAt: null,
        repliedAt: (args.create.repliedAt as Date | null) ?? null,
        createdAt: NOW,
        updatedAt: NOW,
      }),
    );
  const deleteMany = jest
    .fn()
    .mockResolvedValue({ count: options.deleted ?? 0 });
  const prisma = {
    app: {
      findFirst: jest.fn().mockResolvedValue(
        options.app === false
          ? null
          : {
              store: options.store ?? Store.APP_STORE,
              replyGuidelines: options.guidelines ?? null,
            },
      ),
      updateMany: jest
        .fn()
        .mockResolvedValue({ count: options.app === false ? 0 : 1 }),
    },
    review: {
      findFirst: jest.fn().mockResolvedValue(
        options.review === false
          ? null
          : {
              id: 'rev-1',
              reply:
                options.existingText === undefined
                  ? null
                  : { text: options.existingText },
            },
      ),
    },
    reviewReply: { upsert, deleteMany },
    $queryRaw: jest.fn().mockResolvedValue([]),
    withTransaction: jest.fn<
      Promise<unknown>,
      [(tx: unknown) => Promise<unknown>]
    >(),
  };
  prisma.withTransaction.mockImplementation((run) => run(prisma));
  const workspace = {
    require: () => 'ws_1',
  } as unknown as WorkspaceContext;
  const item = jest.fn().mockResolvedValue({
    id: 'rev-1',
    reply:
      options.existingText === undefined
        ? null
        : { text: options.existingText },
  });
  const service = new ReviewRepliesService(
    prisma as unknown as PrismaService,
    workspace,
    { item } as unknown as ReviewsService,
  );
  return { service, upsert, deleteMany, prisma };
};

describe('ReviewRepliesService.patch', () => {
  it('creates a reply from its text', async () => {
    const { service, upsert } = buildService();

    await service.patch('app-1', 'rev-1', { text: 'Thanks!' });

    expect(upsert).toHaveBeenCalledWith({
      where: { reviewId: 'rev-1' },
      create: {
        reviewId: 'rev-1',
        appId: 'app-1',
        workspaceId: 'ws_1',
        text: 'Thanks!',
        repliedAt: null,
      },
      update: { text: 'Thanks!', repliedAt: undefined },
      include: WITH_POSTER,
    });
  });

  it.each([
    ['a text', { text: 'Mine', shownText: 'Old' }, 'Theirs'],
    ['a mark', { replied: true, shownText: 'Old' }, 'Theirs'],
    [
      'a text over a discarded reply',
      { text: 'Mine', shownText: 'Old' },
      undefined,
    ],
    ['a first text', { text: 'Mine', shownText: '' }, 'Theirs'],
  ])(
    'refuses %s when the saved reply is not the shown one',
    async (_, patch, existingText?: string) => {
      const { service, upsert } = buildService({ existingText });

      const refusal: unknown = await service
        .patch('app-1', 'rev-1', patch)
        .catch((error: unknown) => error);

      expect(refusal).toBeInstanceOf(KeptReplyChangedError);
      expect((refusal as KeptReplyChangedError).detail).toMatchObject({
        text: existingText ?? null,
        review: { id: 'rev-1' },
      });
      expect(upsert).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['the shown reply', { text: 'Mine', shownText: ' Theirs ' }, 'Theirs'],
    ['the same text already', { text: 'Mine', shownText: 'Old' }, 'Mine'],
    ['no text, only a mark', { text: 'Mine', shownText: '' }, ''],
    ['no reply', { text: 'Mine', shownText: '' }, undefined],
    ['another reply but the client shows none', { text: 'Mine' }, 'Theirs'],
    [
      'another reply under an undone mark',
      { replied: false, shownText: 'Old' },
      'Theirs',
    ],
  ])('writes when the row holds %s', async (_, patch, existingText) => {
    const { service, upsert } = buildService({ existingText });

    await service.patch('app-1', 'rev-1', patch);

    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it('marks a reply as replied and keeps its text', async () => {
    const { service, upsert } = buildService({ existingText: 'Thanks!' });

    const reply = await service.patch('app-1', 'rev-1', { replied: true });

    const [args] = upsert.mock.calls[0];
    expect(args.create.repliedAt).toBeInstanceOf(Date);
    expect(args.create.text).toBe('');
    expect(args.update.repliedAt).toBeInstanceOf(Date);
    expect(args.update.text).toBeUndefined();
    expect(reply.repliedAt).not.toBeNull();
  });

  it('undoes a mark', async () => {
    const { service, upsert } = buildService({ existingText: 'Thanks!' });

    await service.patch('app-1', 'rev-1', { replied: false });

    expect(upsert.mock.calls[0][0].update.repliedAt).toBeNull();
  });

  it('removes the row when a mark is undone and no text is left', async () => {
    const { service, upsert, deleteMany } = buildService({
      existingText: '',
      deleted: 1,
    });

    const reply = await service.patch('app-1', 'rev-1', { replied: false });

    expect(upsert).not.toHaveBeenCalled();
    expect(deleteMany).toHaveBeenCalledWith({
      where: { reviewId: 'rev-1', appId: 'app-1', text: '' },
    });
    expect(reply).toMatchObject({ text: '', repliedAt: null });
  });

  it('keeps text saved while a mark without text was being undone', async () => {
    const { service, upsert } = buildService({ existingText: '', deleted: 0 });

    await service.patch('app-1', 'rev-1', { replied: false });

    expect(upsert.mock.calls[0][0].update).toEqual({
      text: undefined,
      repliedAt: null,
    });
  });

  it('marks a review with no reply yet without keeping text', async () => {
    const { service, upsert, deleteMany } = buildService();

    await service.patch('app-1', 'rev-1', { replied: true });

    expect(deleteMany).not.toHaveBeenCalled();
    expect(upsert.mock.calls[0][0].create).toMatchObject({ text: '' });
    expect(upsert.mock.calls[0][0].create.repliedAt).toBeInstanceOf(Date);
  });

  it('writes nothing when a review with no reply is unmarked', async () => {
    const { service, upsert, deleteMany } = buildService();

    const reply = await service.patch('app-1', 'rev-1', { replied: false });

    expect(upsert).not.toHaveBeenCalled();
    expect(deleteMany).toHaveBeenCalledTimes(1);
    expect(reply).toMatchObject({ text: '', repliedAt: null });
  });

  it('keeps the stored text when a mark sends empty text', async () => {
    const { service, upsert } = buildService({ existingText: 'Thanks!' });

    await service.patch('app-1', 'rev-1', { text: '  ', replied: true });

    expect(upsert.mock.calls[0][0].update.text).toBeUndefined();
    expect(upsert.mock.calls[0][0].update.repliedAt).toBeInstanceOf(Date);
  });

  it('refuses empty text when the mark is being undone', async () => {
    const { service } = buildService({ existingText: 'Thanks!' });

    await expect(
      service.patch('app-1', 'rev-1', { text: '', replied: false }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("refuses text over the store's limit", async () => {
    const play = buildService({ store: Store.GOOGLE_PLAY });
    const appStore = buildService({ store: Store.APP_STORE });

    await expect(
      play.service.patch('app-1', 'rev-1', { text: 'a'.repeat(351) }),
    ).rejects.toThrow(
      new BadRequestException('A Google Play reply is at most 350 characters'),
    );
    await expect(
      appStore.service.patch('app-1', 'rev-1', { text: 'a'.repeat(351) }),
    ).resolves.toBeDefined();
    await expect(
      appStore.service.patch('app-1', 'rev-1', { text: 'a'.repeat(2001) }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('counts characters the way the store does', async () => {
    const { service } = buildService({ store: Store.GOOGLE_PLAY });

    await expect(
      service.patch('app-1', 'rev-1', {
        text: 'ą好'.repeat(175),
      }),
    ).resolves.toBeDefined();
  });

  it('refuses empty text on a reply that is not being marked', async () => {
    const { service } = buildService();

    await expect(
      service.patch('app-1', 'rev-1', { text: '   ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses a patch that changes nothing', async () => {
    const { service, prisma } = buildService();

    await expect(service.patch('app-1', 'rev-1', {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.app.findFirst).not.toHaveBeenCalled();
  });

  it('refuses a null replied mark that carries no text', async () => {
    const { service, upsert, prisma } = buildService();

    await expect(
      service.patch('app-1', 'rev-1', withNullMark({ replied: null })),
    ).rejects.toThrow(
      new BadRequestException('Send the reply text or a replied mark'),
    );
    expect(prisma.app.findFirst).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it('refuses whitespace text sent with a null replied mark', async () => {
    const { service, upsert } = buildService();

    await expect(
      service.patch(
        'app-1',
        'rev-1',
        withNullMark({ text: '   ', replied: null }),
      ),
    ).rejects.toThrow(new BadRequestException('A reply needs some text'));
    expect(upsert).not.toHaveBeenCalled();
  });

  it('refuses a null text sent with a null replied mark', async () => {
    const { service, upsert } = buildService();

    await expect(
      service.patch(
        'app-1',
        'rev-1',
        withNullMark({ text: null, replied: null }),
      ),
    ).rejects.toThrow(new BadRequestException('A reply needs some text'));
    expect(upsert).not.toHaveBeenCalled();
  });

  it('still saves text sent with a null replied mark', async () => {
    const { service, upsert } = buildService();

    await expect(
      service.patch(
        'app-1',
        'rev-1',
        withNullMark({ text: 'Thanks', replied: null }),
      ),
    ).resolves.toBeDefined();
    expect(upsert.mock.calls[0][0].update.text).toBe('Thanks');
  });

  it('answers 404 for an unknown app or review', async () => {
    await expect(
      buildService({ app: false }).service.patch('app-1', 'rev-1', {
        text: 'x',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      buildService({ review: false }).service.patch('app-1', 'rev-1', {
        text: 'x',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('ReviewRepliesService.remove', () => {
  it('discards a reply', async () => {
    const { service, deleteMany } = buildService();

    await expect(service.remove('app-1', 'rev-1')).resolves.toBeUndefined();
    expect(deleteMany).toHaveBeenCalledWith({
      where: { reviewId: 'rev-1', appId: 'app-1' },
    });
  });

  it('answers 404 for an unknown app', async () => {
    await expect(
      buildService({ app: false }).service.remove('app-1', 'rev-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('answers 404 for a review the app does not have', async () => {
    const { service, deleteMany } = buildService({ review: false });

    await expect(service.remove('app-1', 'rev-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(deleteMany).not.toHaveBeenCalled();
  });
});

describe('ReviewRepliesService guidelines', () => {
  it('answers the guidelines of an app, empty when none', async () => {
    await expect(
      buildService({ guidelines: null }).service.guidelines('app-1'),
    ).resolves.toEqual({ guidelines: '' });
    await expect(
      buildService({
        guidelines: 'Sign as the Habit team.',
      }).service.guidelines('app-1'),
    ).resolves.toEqual({ guidelines: 'Sign as the Habit team.' });
  });

  it('replaces the guidelines and trims them', async () => {
    const { service, prisma } = buildService();

    const saved = await service.setGuidelines(
      'app-1',
      '  Sign as the Habit team.  ',
    );

    expect(prisma.app.updateMany).toHaveBeenCalledWith({
      where: { id: 'app-1' },
      data: { replyGuidelines: 'Sign as the Habit team.' },
    });
    expect(saved).toEqual({ guidelines: 'Sign as the Habit team.' });
  });

  it('clears the guidelines with an empty text', async () => {
    const { service, prisma } = buildService();

    const saved = await service.setGuidelines('app-1', '');

    expect(prisma.app.updateMany).toHaveBeenCalledWith({
      where: { id: 'app-1' },
      data: { replyGuidelines: null },
    });
    expect(saved).toEqual({ guidelines: '' });
  });

  it('answers 404 for an unknown app', async () => {
    const { service } = buildService({ app: false });

    await expect(service.guidelines('app-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.setGuidelines('app-1', 'x')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

interface MarkWrite {
  where: { reviewId: { in: string[] }; repliedAt: unknown };
  data: { repliedAt: Date | null };
}

type RawCall = [TemplateStringsArray, ...unknown[]];

const buildBulkService = (
  options: {
    app?: boolean;
    reviews?: string[];
    raw?: string[];
    updated?: string[];
  } = {},
) => {
  const tx = {
    app: {
      findFirst: jest
        .fn()
        .mockResolvedValue(options.app === false ? null : { id: 'app-1' }),
    },
    review: {
      findMany: jest
        .fn<Promise<{ id: string }[]>, [{ where: { id: { in: string[] } } }]>()
        .mockImplementation(({ where }) =>
          Promise.resolve(
            where.id.in
              .filter((id) => options.reviews?.includes(id) ?? true)
              .map((id) => ({ id })),
          ),
        ),
    },
    reviewReply: {
      updateManyAndReturn: jest
        .fn<Promise<{ reviewId: string }[]>, [MarkWrite]>()
        .mockResolvedValue(
          (options.updated ?? []).map((reviewId) => ({ reviewId })),
        ),
    },
    $queryRaw: jest
      .fn<Promise<{ reviewId: string }[]>, RawCall>()
      .mockResolvedValue((options.raw ?? []).map((reviewId) => ({ reviewId }))),
  };
  const withTransaction = jest.fn(
    (run: (client: typeof tx) => Promise<unknown>) => run(tx),
  );
  const workspace = {
    require: () => 'ws_1',
  } as unknown as WorkspaceContext;
  const service = new ReviewRepliesService(
    { withTransaction } as unknown as PrismaService,
    workspace,
    { item: jest.fn() } as unknown as ReviewsService,
  );
  const raw = () =>
    tx.$queryRaw.mock.calls.map(([sql, ...values]) => ({
      sql: sql.join('?'),
      values,
    }));
  return { service, tx, withTransaction, raw };
};

describe('ReviewRepliesService.markMany', () => {
  it('creates a marked row for every review without a reply or a store reply', async () => {
    const { service, raw } = buildBulkService({ raw: ['rev-1', 'rev-2'] });

    const result = await service.markMany('app-1', {
      reviewIds: ['rev-1', 'rev-2'],
      replied: true,
    });

    expect(raw()).toEqual([
      {
        sql: expect.stringMatching(
          /INSERT INTO "ReviewReply"[\s\S]*FROM "Review"[\s\S]*"repliedAt" IS NULL[\s\S]*ORDER BY "id"[\s\S]*FOR KEY SHARE[\s\S]*ON CONFLICT DO NOTHING[\s\S]*RETURNING "reviewId"/,
        ) as string,
        values: [
          'ws_1',
          expect.any(Date),
          expect.any(Date),
          ['rev-1', 'rev-2'],
          'app-1',
        ],
      },
    ]);
    expect(result).toEqual({ changed: ['rev-1', 'rev-2'] });
  });

  it('marks a draft without a store reply and keeps its text', async () => {
    const { service, tx } = buildBulkService({ updated: ['rev-1'] });

    const result = await service.markMany('app-1', {
      reviewIds: ['rev-1'],
      replied: true,
    });

    expect(tx.reviewReply.updateManyAndReturn).toHaveBeenCalledWith({
      where: {
        reviewId: { in: ['rev-1'] },
        appId: 'app-1',
        repliedAt: null,
        review: { repliedAt: null },
      },
      data: { repliedAt: expect.any(Date) as Date },
      select: { reviewId: true },
    });
    expect(result).toEqual({ changed: ['rev-1'] });
  });

  it('stamps every review it marks with the same time', async () => {
    const { service, tx } = buildBulkService();

    await service.markMany('app-1', { reviewIds: ['rev-1'], replied: true });

    const [, , createdAt, updatedAt] = tx.$queryRaw.mock.calls[0];
    const [marked] = tx.reviewReply.updateManyAndReturn.mock.calls[0];
    expect(createdAt).toBe(marked.data.repliedAt);
    expect(updatedAt).toBe(marked.data.repliedAt);
  });

  it('removes empty replies without a store reply when it takes the mark off', async () => {
    const { service, raw } = buildBulkService({ raw: ['rev-1'] });

    const result = await service.markMany('app-1', {
      reviewIds: ['rev-1'],
      replied: false,
    });

    expect(raw()).toEqual([
      {
        sql: expect.stringMatching(
          /SELECT 1 FROM "Review"[\s\S]*ORDER BY "id"\s+FOR KEY SHARE/,
        ) as string,
        values: [['rev-1'], 'app-1'],
      },
      {
        sql: expect.stringMatching(
          /DELETE FROM "ReviewReply"[\s\S]*"text" = ''[\s\S]*NOT EXISTS[\s\S]*"Review"\."repliedAt" IS NOT NULL[\s\S]*RETURNING "reviewId"/,
        ) as string,
        values: [['rev-1'], 'app-1'],
      },
    ]);
    expect(result).toEqual({ changed: ['rev-1'] });
  });

  it('takes the mark off a draft without a store reply and keeps its text', async () => {
    const { service, tx } = buildBulkService({ updated: ['rev-1'] });

    const result = await service.markMany('app-1', {
      reviewIds: ['rev-1'],
      replied: false,
    });

    expect(tx.reviewReply.updateManyAndReturn).toHaveBeenCalledWith({
      where: {
        reviewId: { in: ['rev-1'] },
        appId: 'app-1',
        repliedAt: { not: null },
        review: { repliedAt: null },
      },
      data: { repliedAt: null },
      select: { reviewId: true },
    });
    expect(result).toEqual({ changed: ['rev-1'] });
  });

  it('answers only the reviews its statements changed, in the order asked', async () => {
    const { service } = buildBulkService({
      raw: ['rev-1'],
      updated: ['rev-4'],
    });

    const result = await service.markMany('app-1', {
      reviewIds: ['rev-4', 'rev-2', 'rev-1', 'rev-3'],
      replied: true,
    });

    expect(result).toEqual({ changed: ['rev-4', 'rev-1'] });
  });

  it('counts a repeated id once', async () => {
    const { service, tx } = buildBulkService({ raw: ['rev-1'] });

    const result = await service.markMany('app-1', {
      reviewIds: ['rev-1', 'rev-1', 'rev-1'],
      replied: true,
    });

    const [marked] = tx.reviewReply.updateManyAndReturn.mock.calls[0];
    expect(marked.where.reviewId.in).toEqual(['rev-1']);
    expect(tx.review.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['rev-1'] }, appId: 'app-1' },
      select: { id: true },
    });
    expect(result).toEqual({ changed: ['rev-1'] });
  });

  it('answers 404 inside the transaction for a review the app does not have', async () => {
    const { service, withTransaction } = buildBulkService({
      reviews: ['rev-1'],
      raw: ['rev-1'],
    });

    await expect(
      service.markMany('app-1', {
        reviewIds: ['rev-1', 'rev-other'],
        replied: true,
      }),
    ).rejects.toThrow('Review rev-other not found');
    expect(withTransaction).toHaveBeenCalledTimes(1);
  });

  it('answers 404 for an unknown app before any write', async () => {
    const { service, tx } = buildBulkService({ app: false });

    await expect(
      service.markMany('app-1', { reviewIds: ['rev-1'], replied: true }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.$queryRaw).not.toHaveBeenCalled();
    expect(tx.reviewReply.updateManyAndReturn).not.toHaveBeenCalled();
    expect(tx.review.findMany).not.toHaveBeenCalled();
  });
});
