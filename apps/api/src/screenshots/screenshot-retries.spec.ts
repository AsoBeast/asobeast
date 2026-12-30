import { Logger } from '@nestjs/common';
import { Store } from '@prisma/client';
import type { Job } from 'bullmq';
import type { ChangesService } from '../changes/changes.service';
import type { WorkspaceContext } from '../common/tenancy/workspace-context';
import { READ_SCREENSHOTS_JOB_OPTIONS } from '../jobs/job-options';
import type { ReadScreenshotsPayload } from '../jobs/jobs.types';
import type { ErrorTracking } from '../observability/error-tracking.service';
import type { PrismaService } from '../prisma/prisma.service';
import { ScreenshotFetchError } from '../store-providers/errors';
import type { ScreenshotImageSource } from '../store-providers/screenshot-image.source';
import { CaptionChangeRecorder } from './caption-change-recorder';
import type { OcrEngine } from './ocr-engine';
import type { ScreenshotPolicy } from './screenshot-policy';
import { MAX_UNDELIVERED, ScreenshotReader } from './screenshot-reader';
import { MAX_RECORDED_SCREENSHOTS } from './screenshot-rows';
import type { CacheEntry, ScreenshotTextCache } from './screenshot-text-cache';
import { ScreenshotsWorker } from './screenshots.worker';

jest.mock('./image-preprocess', () => ({
  prepareForOcr: (image: Buffer) =>
    Promise.resolve({
      height: 2341,
      passes: [{ image, thresholding: 'otsu' }],
    }),
}));

interface Row {
  snapshotId: string;
  position: number;
  url: string;
  assetKey: string;
  status: string;
  caption: string | null;
  recipe: string | null;
}

const ATTEMPTS = READ_SCREENSHOTS_JOB_OPTIONS.attempts;
const CAPTURED: Record<string, Date> = {
  snap_1: new Date('2026-10-06T03:00:00.000Z'),
  snap_2: new Date('2026-10-07T03:00:00.000Z'),
};

const busy = () => new ScreenshotFetchError('answered 503', true);
const gone = () => new ScreenshotFetchError('answered 404', false);

const captionOf = (image: string) => `${image} ${image} ${image}`;

const countOf = (requests: string[], image: string) =>
  requests.filter((each) => each === image).length;

const row = (snapshotId: string, position: number, image: string): Row => ({
  snapshotId,
  position,
  url: image,
  assetKey: image,
  status: 'pending',
  caption: null,
  recipe: null,
});

const listing = (snapshotId: string, images: string[]) =>
  images.map((image, index) => row(snapshotId, index + 1, image));

const readRow = (snapshotId: string, position: number, image: string): Row => ({
  ...row(snapshotId, position, image),
  status: 'read',
  caption: captionOf(image),
  recipe: 'ocr2:eng',
});

const readListing = (snapshotId: string, images: string[]) =>
  images.map((image, index) => readRow(snapshotId, index + 1, image));

const build = (
  rows: Row[],
  answer: (image: string, attempt: number) => Error | null,
) => {
  const requests: string[] = [];
  const texts = new Map<string, CacheEntry>();
  let attempt = 0;
  const matching = (where: { snapshotId: string; status?: string }) =>
    rows.filter(
      (each) =>
        each.snapshotId === where.snapshotId &&
        (where.status === undefined || each.status === where.status),
    );
  const prisma = {
    appSnapshot: {
      findFirst: ({
        where,
      }: {
        where: { id?: string; capturedAt?: { lt?: Date; gt?: Date } };
      }) => {
        const id =
          where.id ??
          Object.keys(CAPTURED).find((each) =>
            where.capturedAt?.lt
              ? CAPTURED[each] < where.capturedAt.lt
              : CAPTURED[each] > (where.capturedAt?.gt ?? CAPTURED[each]),
          );
        return Promise.resolve(
          id === undefined
            ? null
            : {
                id,
                appId: 'app_1',
                capturedAt: CAPTURED[id],
                country: null,
                localization: null,
                app: { store: Store.APP_STORE, country: 'us' },
              },
        );
      },
    },
    snapshotScreenshot: {
      findMany: ({
        where,
      }: {
        where: { snapshotId: string; status?: string };
      }) => Promise.resolve(matching(where).map((each) => ({ ...each }))),
      update: ({
        where: { snapshotId_position: key },
        data,
      }: {
        where: {
          snapshotId_position: { snapshotId: string; position: number };
        };
        data: Partial<Row>;
      }) => {
        const found = rows.find(
          (each) =>
            each.snapshotId === key.snapshotId &&
            each.position === key.position,
        );
        return Promise.resolve(Object.assign(found ?? {}, data));
      },
      updateMany: ({
        where,
        data,
      }: {
        where: { snapshotId: string; status: string };
        data: Partial<Row>;
      }) => {
        matching(where).forEach((each) => Object.assign(each, data));
        return Promise.resolve({ count: 0 });
      },
    },
  } as unknown as PrismaService;
  const cache = {
    find: (assetKey: string) => Promise.resolve(texts.get(assetKey) ?? null),
    store: (entry: CacheEntry) => {
      texts.set(entry.assetKey, entry);
      return Promise.resolve(entry);
    },
  } as unknown as ScreenshotTextCache;
  const source = {
    read: (image: string) => {
      requests.push(image);
      const error = answer(image, attempt);
      return error
        ? Promise.reject(error)
        : Promise.resolve(Buffer.from(image));
    },
  } as unknown as ScreenshotImageSource;
  const engine = {
    name: 'fake-engine',
    read: (image: Buffer) =>
      Promise.resolve([
        {
          text: captionOf(image.toString()),
          confidence: 96,
          left: 0,
          top: 198,
          width: 900,
          height: 102,
        },
      ]),
  } as unknown as OcrEngine;
  const recordCaptionChange = jest.fn().mockResolvedValue(undefined);
  const capture = jest.fn();
  const worker = new ScreenshotsWorker(
    new ScreenshotReader(
      prisma,
      { languagesFor: () => ['eng'] } as unknown as ScreenshotPolicy,
      cache,
      source,
      engine,
      new CaptionChangeRecorder(prisma, {
        recordCaptionChange,
      } as unknown as ChangesService),
    ),
    {
      runScope: <T>(_scope: unknown, work: () => Promise<T>) => work(),
    } as unknown as WorkspaceContext,
    { capture } as unknown as ErrorTracking,
  );
  const run = async (snapshotId: string) => {
    const job = {
      data: { appId: 'app_1', snapshotId, workspaceId: 'ws_1' },
      attemptsMade: 0,
      opts: { attempts: ATTEMPTS },
    } as unknown as Job<ReadScreenshotsPayload>;
    for (attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
      try {
        await worker.process(job);
        return attempt;
      } catch (error) {
        job.attemptsMade = attempt;
        await worker.onFailed(job, error as Error);
      }
    }
    return ATTEMPTS;
  };
  const statuses = (snapshotId: string) =>
    matching({ snapshotId }).map((each) => each.status);
  return { run, requests, statuses, recordCaptionChange };
};

describe('a screenshot the image server cannot deliver', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
  });

  afterEach(() => warn.mockRestore());

  it('costs no other screenshot its caption', async () => {
    const { run, requests, statuses } = build(
      listing('snap_2', ['a', 'b', 'broken', 'd', 'e']),
      (image) => (image === 'broken' ? busy() : null),
    );

    await run('snap_2');

    expect(statuses('snap_2')).toEqual([
      'read',
      'read',
      'failed',
      'read',
      'read',
    ]);
    expect([...requests].sort()).toEqual([
      'a',
      'b',
      'broken',
      'broken',
      'broken',
      'broken',
      'd',
      'e',
    ]);
  });

  it.each([
    ['first', ['broken', 'b', 'c']],
    ['last', ['a', 'b', 'broken']],
  ])('is read around when it stands %s', async (_place, images) => {
    const { run, statuses } = build(listing('snap_2', images), (image) =>
      image === 'broken' ? busy() : null,
    );

    await run('snap_2');

    expect(statuses('snap_2')).toEqual(
      images.map((image) => (image === 'broken' ? 'failed' : 'read')),
    );
  });

  it('is read around when several broken ones come first', async () => {
    const images = ['x1', 'x2', 'x3', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
    const { run, requests, statuses } = build(
      listing('snap_2', images),
      (image) => (image.startsWith('x') ? busy() : null),
    );

    await run('snap_2');

    expect(statuses('snap_2')).toEqual(
      images.map((image) => (image.startsWith('x') ? 'failed' : 'read')),
    );
    expect(countOf(requests, 'x1')).toBe(ATTEMPTS);
    expect(countOf(requests, 'd')).toBe(1);
  });

  it('shares the attempts with more broken ones than one attempt asks for', async () => {
    const images = ['x1', 'x2', 'x3', 'x4', 'e'];
    const { run, requests, statuses } = build(
      listing('snap_2', images),
      (image) => (image.startsWith('x') ? busy() : null),
    );

    await run('snap_2');

    expect(statuses('snap_2').at(-1)).toBe('read');
    expect(images.slice(0, 4).map((image) => countOf(requests, image))).toEqual(
      [3, 3, 3, 3],
    );
  });

  it('is asked for a few times only when the whole server is down', async () => {
    const images = Array.from(
      { length: MAX_RECORDED_SCREENSHOTS },
      (_, index) => `x${index + 1}`,
    );
    const { run, requests, statuses } = build(listing('snap_2', images), busy);

    await run('snap_2');

    expect(requests).toHaveLength(ATTEMPTS * MAX_UNDELIVERED);
    expect(new Set(requests)).toEqual(new Set(images));
    expect(new Set(statuses('snap_2'))).toEqual(new Set(['failed']));
  });

  it('is read on a later attempt without another request for the others', async () => {
    const { run, requests, statuses } = build(
      listing('snap_2', ['a', 'late', 'c']),
      (image, attempt) => (image === 'late' && attempt === 1 ? busy() : null),
    );

    await expect(run('snap_2')).resolves.toBe(2);

    expect(statuses('snap_2')).toEqual(['read', 'read', 'read']);
    expect(requests).toEqual(['a', 'late', 'c', 'late']);
  });

  it('is retried beside one that is gone for good', async () => {
    const { run, requests, statuses } = build(
      listing('snap_2', ['gone', 'broken', 'c']),
      (image) => ({ gone: gone(), broken: busy() })[image] ?? null,
    );

    await run('snap_2');

    expect(statuses('snap_2')).toEqual(['failed', 'failed', 'read']);
    expect(countOf(requests, 'gone')).toBe(1);
    expect(countOf(requests, 'broken')).toBe(ATTEMPTS);
  });

  it('settles both places when the same image stands twice', async () => {
    const { run, requests, statuses } = build(
      listing('snap_2', ['twin', 'b', 'twin']),
      (image, attempt) => (image === 'twin' && attempt === 1 ? busy() : null),
    );

    await run('snap_2');

    expect(statuses('snap_2')).toEqual(['read', 'read', 'read']);
    expect(countOf(requests, 'twin')).toBe(3);
  });

  it('keeps the caption changes of the others', async () => {
    const { run, recordCaptionChange } = build(
      [
        ...readListing('snap_1', ['a', 'b', 'c', 'd', 'e']),
        ...listing('snap_2', ['a2', 'b', 'broken', 'd', 'e2']),
      ],
      (image) => (image === 'broken' ? busy() : null),
    );

    await run('snap_2');

    expect(recordCaptionChange).toHaveBeenCalledTimes(1);
    expect(recordCaptionChange).toHaveBeenCalledWith(
      expect.objectContaining({
        since: CAPTURED.snap_2,
        added: [captionOf('a2'), captionOf('e2')],
        removed: [captionOf('a'), captionOf('e')],
      }),
    );
  });
});
