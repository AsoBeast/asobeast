import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { UnknownStorefrontError } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { MAX_APP_ANNOTATIONS, AnnotationsService } from './annotations.service';
import { CreateAnnotationDto } from './dto/create-annotation.dto';

const ROW = {
  id: 'ann_1',
  appId: 'app_1',
  date: new Date('2026-10-08T00:00:00.000Z'),
  label: 'Release 5.21.0',
  market: 'de',
  tag: 'wave',
  createdAt: new Date('2026-10-08T09:00:00.000Z'),
};

const dto = (overrides: Partial<CreateAnnotationDto> = {}) => ({
  date: '2026-10-08',
  label: 'Release 5.21.0',
  ...overrides,
});

const build = (
  app: { id: string; store: 'APP_STORE' } | null = {
    id: 'app_1',
    store: 'APP_STORE',
  },
) => {
  const tx = {
    $executeRaw: jest.fn().mockResolvedValue(0),
    appAnnotation: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue(ROW),
    },
  };
  const prisma = {
    app: {
      findFirst: jest.fn().mockResolvedValue(app),
    },
    appAnnotation: {
      create: tx.appAnnotation.create,
      findMany: jest.fn().mockResolvedValue([ROW]),
      count: tx.appAnnotation.count,
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    withTransaction: jest.fn((run: (client: unknown) => Promise<unknown>) =>
      run(tx),
    ),
  };
  const service = new AnnotationsService(prisma as unknown as PrismaService);
  return { service, prisma, tx };
};

describe('AnnotationsService', () => {
  it('stores an annotation with a UTC day and answers the item', async () => {
    const { service, prisma } = build();

    const item = await service.create(
      'app_1',
      dto({ market: 'de', tag: 'Wave' }),
    );

    expect(item).toEqual({
      id: 'ann_1',
      appId: 'app_1',
      date: '2026-10-08',
      label: 'Release 5.21.0',
      market: 'de',
      tag: 'wave',
      createdAt: '2026-10-08T09:00:00.000Z',
    });
    expect(prisma.appAnnotation.create).toHaveBeenCalledWith({
      data: {
        appId: 'app_1',
        date: new Date('2026-10-08T00:00:00.000Z'),
        label: 'Release 5.21.0',
        market: 'de',
        tag: 'Wave',
      },
    });
  });

  it('refuses an app it cannot see', async () => {
    const { service } = build(null);

    await expect(service.create('app_1', dto())).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it.each(['xx', 'US'])(
    'refuses a market the store does not list: %s',
    async (market) => {
      const { service, prisma } = build();

      await expect(
        service.create('app_1', dto({ market })),
      ).rejects.toBeInstanceOf(UnknownStorefrontError);
      expect(prisma.appAnnotation.create).not.toHaveBeenCalled();
    },
  );

  it('refuses another annotation once the app holds the cap', async () => {
    const { service, prisma, tx } = build();
    tx.appAnnotation.count.mockResolvedValue(MAX_APP_ANNOTATIONS);

    await expect(service.create('app_1', dto())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.appAnnotation.create).not.toHaveBeenCalled();
  });

  it('counts and creates inside one transaction held under the app lock', async () => {
    const { service, prisma, tx } = build();

    await service.create('app_1', dto());

    expect(prisma.withTransaction).toHaveBeenCalledTimes(1);
    const lock = tx.$executeRaw.mock.calls[0] as unknown as [
      TemplateStringsArray,
      ...unknown[],
    ];
    expect(lock[0].join('?')).toContain('pg_advisory_xact_lock');
    expect(lock[0].join('?')).toContain('hashtext');
    expect(lock[1]).toEqual(expect.any(Number));
    expect(lock[2]).toBe('app_1');
    expect(prisma.withTransaction.mock.invocationCallOrder[0]).toBeLessThan(
      tx.appAnnotation.create.mock.invocationCallOrder[0],
    );
  });

  it('lists the annotations of one app, oldest day first', async () => {
    const { service, prisma } = build();

    await service.list('app_1');

    expect(prisma.app.findFirst).toHaveBeenCalledWith({
      where: { id: 'app_1' },
      select: { id: true },
    });
    expect(prisma.appAnnotation.findMany).toHaveBeenCalledWith({
      where: { appId: 'app_1' },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
  });

  it('answers 404 for an unknown app on list', async () => {
    const { service } = build(null);

    await expect(service.list('app_1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  describe('between', () => {
    const FROM = new Date('2026-10-01T00:00:00.000Z');
    const TO = new Date('2026-10-31T00:00:00.000Z');

    it('answers the annotations dated in the range, oldest first', async () => {
      const { service, prisma } = build();

      const items = await service.between('app_1', FROM, TO);

      expect(prisma.appAnnotation.findMany).toHaveBeenCalledWith({
        where: { appId: 'app_1', date: { gte: FROM, lte: TO } },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });
      expect(items.map((item) => item.id)).toEqual(['ann_1']);
    });

    it('keeps every market and the market asked for', async () => {
      const { service, prisma } = build();

      await service.between('app_1', FROM, TO, 'de');

      expect(prisma.appAnnotation.findMany).toHaveBeenCalledWith({
        where: {
          appId: 'app_1',
          date: { gte: FROM, lte: TO },
          OR: [{ market: null }, { market: 'de' }],
        },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });
    });

    it('answers 404 for an unknown app', async () => {
      const { service, prisma } = build(null);

      await expect(service.between('app_1', FROM, TO)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.appAnnotation.findMany).not.toHaveBeenCalled();
    });
  });

  it('removes an annotation of this app', async () => {
    const { service, prisma } = build();

    await service.remove('app_1', 'ann_1');

    expect(prisma.appAnnotation.deleteMany).toHaveBeenCalledWith({
      where: { id: 'ann_1', appId: 'app_1' },
    });
  });

  it('answers 404 when the delete removed nothing', async () => {
    const { service, prisma } = build();
    prisma.appAnnotation.deleteMany.mockResolvedValue({ count: 0 });

    await expect(service.remove('app_1', 'ann_1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
