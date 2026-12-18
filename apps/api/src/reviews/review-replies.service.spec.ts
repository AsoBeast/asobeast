import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Store } from '@prisma/client';
import type { ReviewReplyPatchRequest } from '@asobeast/shared';
import type { WorkspaceContext } from '../common/tenancy/workspace-context';
import type { PrismaService } from '../prisma/prisma.service';
import { ReviewRepliesService } from './review-replies.service';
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
  };
  const workspace = {
    require: () => 'ws_1',
  } as unknown as WorkspaceContext;
  const service = new ReviewRepliesService(
    prisma as unknown as PrismaService,
    workspace,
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

interface StoredReview {
  id: string;
  repliedAt?: Date | null;
  reply?: { text: string; repliedAt: Date | null } | null;
}

const MARKED_AT = new Date('2026-10-10T08:00:00.000Z');

const buildBulkService = (
  stored: StoredReview[],
  options: { app?: boolean } = {},
) => {
  const findMany = jest
    .fn<Promise<unknown>, [{ where: { id: { in: string[] } } }]>()
    .mockImplementation(({ where }) =>
      Promise.resolve(
        stored
          .filter((review) => where.id.in.includes(review.id))
          .map((review) => ({
            id: review.id,
            repliedAt: review.repliedAt ?? null,
            reply: review.reply ?? null,
          })),
      ),
    );
  const write = () =>
    jest
      .fn<Promise<{ count: number }>, [unknown]>()
      .mockResolvedValue({ count: 0 });
  const order: string[] = [];
  findMany.mockImplementationOnce(({ where }) => {
    order.push('read');
    return Promise.resolve(
      stored
        .filter((review) => where.id.in.includes(review.id))
        .map((review) => ({
          id: review.id,
          repliedAt: review.repliedAt ?? null,
          reply: review.reply ?? null,
        })),
    );
  });
  const tx = {
    $queryRaw: jest.fn(() => {
      order.push('lock');
      return Promise.resolve([]);
    }),
    app: {
      findFirst: jest
        .fn()
        .mockResolvedValue(options.app === false ? null : { id: 'app-1' }),
    },
    review: { findMany },
    reviewReply: {
      createMany: write(),
      updateMany: write(),
      deleteMany: write(),
    },
  };
  const withTransaction = jest.fn(
    (run: (client: typeof tx) => Promise<unknown>) => run(tx),
  );
  const prisma = { withTransaction };
  const workspace = {
    require: () => 'ws_1',
  } as unknown as WorkspaceContext;
  const service = new ReviewRepliesService(
    prisma as unknown as PrismaService,
    workspace,
  );
  const writes = () => [
    ...tx.reviewReply.createMany.mock.calls,
    ...tx.reviewReply.updateMany.mock.calls,
    ...tx.reviewReply.deleteMany.mock.calls,
  ];
  return { service, tx, withTransaction, writes, order };
};

describe('ReviewRepliesService.markMany', () => {
  it('creates an empty marked row for a review without a reply', async () => {
    const { service, tx } = buildBulkService([
      { id: 'rev-1' },
      { id: 'rev-2' },
    ]);

    const result = await service.markMany('app-1', {
      reviewIds: ['rev-1', 'rev-2'],
      replied: true,
    });

    expect(tx.reviewReply.createMany).toHaveBeenCalledTimes(1);
    expect(tx.reviewReply.createMany).toHaveBeenCalledWith({
      data: [
        {
          reviewId: 'rev-1',
          appId: 'app-1',
          workspaceId: 'ws_1',
          text: '',
          repliedAt: expect.any(Date) as Date,
        },
        {
          reviewId: 'rev-2',
          appId: 'app-1',
          workspaceId: 'ws_1',
          text: '',
          repliedAt: expect.any(Date) as Date,
        },
      ],
      skipDuplicates: true,
    });
    expect(result).toEqual({ changed: ['rev-1', 'rev-2'] });
  });

  it('keeps the text of a draft when it marks it', async () => {
    const { service, tx } = buildBulkService([
      { id: 'rev-1', reply: { text: 'Thanks!', repliedAt: null } },
    ]);

    const result = await service.markMany('app-1', {
      reviewIds: ['rev-1'],
      replied: true,
    });

    expect(tx.reviewReply.updateMany).toHaveBeenCalledWith({
      where: { reviewId: { in: ['rev-1'] }, appId: 'app-1', repliedAt: null },
      data: { repliedAt: expect.any(Date) as Date },
    });
    expect(tx.reviewReply.createMany).not.toHaveBeenCalled();
    expect(result).toEqual({ changed: ['rev-1'] });
  });

  it('leaves a review with a known store reply alone either way', async () => {
    const stored = [
      {
        id: 'rev-1',
        repliedAt: MARKED_AT,
        reply: { text: 'Posted', repliedAt: MARKED_AT },
      },
      { id: 'rev-2', repliedAt: MARKED_AT },
    ];
    const { service, writes } = buildBulkService(stored);

    const marked = await service.markMany('app-1', {
      reviewIds: ['rev-1', 'rev-2'],
      replied: true,
    });
    const unmarked = await service.markMany('app-1', {
      reviewIds: ['rev-1', 'rev-2'],
      replied: false,
    });

    expect(marked).toEqual({ changed: [] });
    expect(unmarked).toEqual({ changed: [] });
    expect(writes()).toEqual([]);
  });

  it('deletes the empty row when it unmarks a review without text', async () => {
    const { service, tx } = buildBulkService([
      { id: 'rev-1', reply: { text: '', repliedAt: MARKED_AT } },
    ]);

    const result = await service.markMany('app-1', {
      reviewIds: ['rev-1'],
      replied: false,
    });

    expect(tx.reviewReply.deleteMany).toHaveBeenCalledWith({
      where: { reviewId: { in: ['rev-1'] }, appId: 'app-1', text: '' },
    });
    expect(tx.reviewReply.updateMany).not.toHaveBeenCalled();
    expect(result).toEqual({ changed: ['rev-1'] });
  });

  it('keeps the text of a draft when it unmarks it', async () => {
    const { service, tx } = buildBulkService([
      { id: 'rev-1', reply: { text: 'Thanks!', repliedAt: MARKED_AT } },
    ]);

    await service.markMany('app-1', { reviewIds: ['rev-1'], replied: false });

    expect(tx.reviewReply.updateMany).toHaveBeenCalledWith({
      where: {
        reviewId: { in: ['rev-1'] },
        appId: 'app-1',
        repliedAt: { not: null },
      },
      data: { repliedAt: null },
    });
    expect(tx.reviewReply.deleteMany).not.toHaveBeenCalled();
  });

  it('skips a review already in the wanted state', async () => {
    const { service, writes } = buildBulkService([
      { id: 'rev-1', reply: { text: '', repliedAt: MARKED_AT } },
      { id: 'rev-2' },
      { id: 'rev-3', reply: { text: 'Draft', repliedAt: null } },
    ]);

    const marked = await service.markMany('app-1', {
      reviewIds: ['rev-1'],
      replied: true,
    });
    const unmarked = await service.markMany('app-1', {
      reviewIds: ['rev-2', 'rev-3'],
      replied: false,
    });

    expect(marked).toEqual({ changed: [] });
    expect(unmarked).toEqual({ changed: [] });
    expect(writes()).toEqual([]);
  });

  it('counts a repeated id once', async () => {
    const { service, tx } = buildBulkService([{ id: 'rev-1' }]);

    const result = await service.markMany('app-1', {
      reviewIds: ['rev-1', 'rev-1', 'rev-1'],
      replied: true,
    });

    expect(tx.review.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ['rev-1'] }, appId: 'app-1' },
      }),
    );
    expect(tx.reviewReply.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [expect.objectContaining({ reviewId: 'rev-1' })],
      }),
    );
    expect(result).toEqual({ changed: ['rev-1'] });
  });

  it('answers 404 for a review of another app and changes nothing', async () => {
    const { service, writes } = buildBulkService([{ id: 'rev-1' }]);

    await expect(
      service.markMany('app-1', {
        reviewIds: ['rev-1', 'rev-other'],
        replied: true,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(writes()).toEqual([]);
  });

  it('answers 404 for an unknown app before locking or reading any review', async () => {
    const { service, tx, writes } = buildBulkService([{ id: 'rev-1' }], {
      app: false,
    });

    await expect(
      service.markMany('app-1', { reviewIds: ['rev-1'], replied: true }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.$queryRaw).not.toHaveBeenCalled();
    expect(tx.review.findMany).not.toHaveBeenCalled();
    expect(writes()).toEqual([]);
  });

  it('locks the reviews and their replies before it reads them', async () => {
    const { service, order } = buildBulkService([{ id: 'rev-1' }]);

    await service.markMany('app-1', { reviewIds: ['rev-1'], replied: true });

    expect(order).toEqual(['lock', 'lock', 'read']);
  });

  it('removes an empty unmarked reply when it takes the mark off, as patch does', async () => {
    const { service, tx } = buildBulkService([
      { id: 'rev-1', reply: { text: '', repliedAt: null } },
    ]);

    const result = await service.markMany('app-1', {
      reviewIds: ['rev-1'],
      replied: false,
    });

    expect(tx.reviewReply.deleteMany).toHaveBeenCalledWith({
      where: { reviewId: { in: ['rev-1'] }, appId: 'app-1', text: '' },
    });
    expect(result).toEqual({ changed: ['rev-1'] });
  });

  it('groups each kind of change into one statement in one transaction', async () => {
    const { service, tx, withTransaction } = buildBulkService([
      { id: 'rev-1' },
      { id: 'rev-2' },
      { id: 'rev-3', reply: { text: 'Draft', repliedAt: null } },
      { id: 'rev-4', reply: { text: 'Other draft', repliedAt: null } },
    ]);

    const result = await service.markMany('app-1', {
      reviewIds: ['rev-4', 'rev-1', 'rev-3', 'rev-2'],
      replied: true,
    });

    expect(withTransaction).toHaveBeenCalledTimes(1);
    expect(tx.review.findMany).toHaveBeenCalledTimes(1);
    expect(tx.reviewReply.createMany).toHaveBeenCalledTimes(1);
    expect(tx.reviewReply.updateMany).toHaveBeenCalledTimes(1);
    const [marked] = tx.reviewReply.updateMany.mock.calls[0] as [
      { where: { reviewId: { in: string[] } } },
    ];
    expect([...marked.where.reviewId.in].sort()).toEqual(['rev-3', 'rev-4']);
    expect(result).toEqual({ changed: ['rev-4', 'rev-1', 'rev-3', 'rev-2'] });
  });

  it('stamps every review it marks with the same time', async () => {
    const { service, tx } = buildBulkService([
      { id: 'rev-1' },
      { id: 'rev-2', reply: { text: 'Draft', repliedAt: null } },
    ]);

    await service.markMany('app-1', {
      reviewIds: ['rev-1', 'rev-2'],
      replied: true,
    });

    const [created] = tx.reviewReply.createMany.mock.calls[0] as [
      { data: Array<{ repliedAt: Date }> },
    ];
    const [updated] = tx.reviewReply.updateMany.mock.calls[0] as [
      { data: { repliedAt: Date } },
    ];
    expect(created.data[0].repliedAt).toBe(updated.data.repliedAt);
  });
});
