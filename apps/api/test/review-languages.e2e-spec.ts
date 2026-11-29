import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import { App } from 'supertest/types';
import { MailerService } from '../src/alerts/mailer.service';
import { AppModule } from '../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import {
  NEW_LANGUAGE_REVIEW_PAGES,
  ReviewsService,
} from '../src/reviews/reviews.service';
import { googlePlayReviewLanguages } from '../src/store-providers/play-review-languages';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import { ReviewResult } from '../src/store-providers/types';
import { testDb } from './helpers/test-db';
import { asWorkspace } from './helpers/tenancy';
import { obliterateQueues, pauseQueues } from './obliterate-queues';

const DAY_MS = 24 * 60 * 60 * 1000;

const review = (reviewId: string, daysAgo: number): ReviewResult => ({
  reviewId,
  userName: reviewId,
  score: 1,
  title: reviewId,
  text: `review ${reviewId}`,
  version: '3.1.0',
  updatedAt: new Date(Date.now() - daysAgo * DAY_MS),
});

const reviewsByLanguage = (): Record<string, ReviewResult[]> => ({
  en: [review('en-old', 2)],
  nl: [review('nl-1', 0), review('nl-2', 1), review('nl-3', 1)],
  fr: [review('fr-1', 0), review('fr-2', 1)],
});

describe('review languages new to an app (e2e)', () => {
  jest.setTimeout(45_000);

  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let appId: string;
  let asked: [number, readonly string[]][];
  let byLanguage: Record<string, ReviewResult[]>;

  const sync = () =>
    asWorkspace(app, () =>
      app.get(ReviewsService).syncReviews({ appId, pages: 1, backfill: false }),
    );

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(MailerService)
      .useValue({ enabled: true, send: jest.fn() })
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    await pauseQueues(app);
    prisma = testDb();
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
  });

  beforeEach(async () => {
    await obliterateQueues(app);
    await pauseQueues(app);
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "AlertEvent", "Webhook" RESTART IDENTITY CASCADE',
    );
    appId = (
      await prisma.app.create({
        data: {
          workspaceId: DEFAULT_WORKSPACE_ID,
          store: Store.GOOGLE_PLAY,
          storeAppId: 'be.bmid.itsme',
          country: 'be',
          name: 'itsme',
        },
      })
    ).id;
    await prisma.review.create({
      data: {
        appId,
        reviewId: 'en-old',
        score: 1,
        text: 'review en-old',
        reviewedAt: new Date(Date.now() - 2 * DAY_MS),
      },
    });
    await prisma.webhook.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        url: 'https://hooks.example.com/reviews',
        events: ['review.new', 'review.negative', 'review.spike'],
      },
    });
    asked = [];
    byLanguage = reviewsByLanguage();
    jest.spyOn(app.get(StoreProviderRegistry), 'get').mockReturnValue({
      store: Store.GOOGLE_PLAY,
      reviews: (
        _id: string,
        country: string,
        pages: number,
        languages: readonly string[] = googlePlayReviewLanguages(country),
      ) => {
        asked.push([pages, languages]);
        return Promise.resolve(
          languages.flatMap((language) => byLanguage[language] ?? []),
        );
      },
    } as unknown as ReturnType<StoreProviderRegistry['get']>);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  it('stores the reviews of a newly read language without alerting on them', async () => {
    await sync();

    expect(asked).toEqual([
      [NEW_LANGUAGE_REVIEW_PAGES, ['nl']],
      [NEW_LANGUAGE_REVIEW_PAGES, ['fr']],
      [1, ['en', 'nl', 'fr']],
    ]);
    expect(await prisma.review.count({ where: { appId } })).toBe(6);
    expect(await prisma.alertEvent.count()).toBe(0);
    expect(
      (
        await prisma.app.findUniqueOrThrow({
          where: { id: appId },
          select: { reviewLanguages: true },
        })
      ).reviewLanguages,
    ).toEqual(['en', 'nl', 'fr']);
  });

  it('alerts on a review that arrives after the languages were synced', async () => {
    await sync();
    byLanguage.fr = [...byLanguage.fr, review('fr-new', 0)];
    asked = [];

    await sync();

    expect(asked).toEqual([[1, ['en', 'nl', 'fr']]]);
    expect(
      await prisma.alertEvent.count({ where: { event: 'review.new' } }),
    ).toBe(1);
    expect(
      await prisma.alertEvent.count({ where: { event: 'review.negative' } }),
    ).toBe(1);
    expect(
      await prisma.alertEvent.count({ where: { event: 'review.spike' } }),
    ).toBe(0);
  });
});
