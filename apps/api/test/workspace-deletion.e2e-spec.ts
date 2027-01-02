import './helpers/enable-stripe';
import { ConflictException, INestApplication, Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import type Stripe from 'stripe';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { AccountDeletionService } from '../src/account/account-deletion.service';
import { STRIPE_CLIENT } from '../src/billing/stripe.client';
import { WorkspaceContext } from '../src/common/tenancy/workspace-context';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  keywordMarketsByWorkspace,
  sumKeywordMarkets,
} from '../src/auth/keyword-markets';
import { TENANT_TABLES } from '../src/common/tenancy/tenant-tables';
import { restoreAuthEnv } from './helpers/auth-env';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';
import { testDb } from './helpers/test-db';

const WORKSPACE = 'ws_deletion_target';
const NEIGHBOUR = 'ws_deletion_neighbour';
const RACED = 'ws_deletion_raced';
const CUSTOMER = 'cus_deletion_target';
const KEYWORD_TEXT = 'deletion habit tracker';
const DAY = new Date('2026-08-14T00:00:00.000Z');

interface Seeded {
  appId: string;
  competitorId: string;
  groupId: string;
  folderId: string;
  userId: string;
  tokenId: string;
  inviteId: string;
  snapshotId: string;
  keywordId: string;
  webhookId: string;
  emailAlertId: string;
  deliveryId: string;
  alertEventId: string;
  actionId: string;
  reviewId: string;
  changeId: string;
  aiCallId: string;
  storeConnectionId: string;
}

describe('Workspace deletion (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let deletion: AccountDeletionService;
  let seeded: Seeded;
  let sizesBeforeErasure = { members: 0, apps: 0, keywordMarkets: 0 };
  const deletedCustomers: string[] = [];
  let whileDeleting: () => Promise<unknown> = () => Promise.resolve();
  const stripe = {
    customers: {
      del: async (id: string) => {
        deletedCustomers.push(id);
        await whileDeleting();
        return { id, object: 'customer', deleted: true };
      },
    },
  } as unknown as Stripe;

  async function seed(workspaceId: string): Promise<Seeded> {
    await prisma.workspace.upsert({
      where: { id: workspaceId },
      update: {},
      create: { id: workspaceId, name: workspaceId },
    });
    const user = await prisma.user.create({
      data: {
        workspaceId,
        email: `${workspaceId}@deletion.example.com`,
        passwordHash: 'login-unused',
        role: 'owner',
      },
    });
    const token = await prisma.apiToken.create({
      data: {
        userId: user.id,
        name: 'deletion',
        tokenHash: `hash-${workspaceId}`,
        prefix: 'asob_delete',
      },
    });
    const invite = await prisma.workspaceInvite.create({
      data: {
        workspaceId,
        email: `invited-${workspaceId}@deletion.example.com`,
        role: 'member',
        tokenHash: `invite-${workspaceId}`,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    const group = await prisma.appGroup.create({
      data: { workspaceId, name: `group-${workspaceId}` },
    });
    const folder = await prisma.appFolder.create({
      data: { workspaceId, name: `folder-${workspaceId}` },
    });
    await prisma.reviewReplyTemplate.create({
      data: {
        workspaceId,
        name: 'Thanks',
        text: 'Hi {author}, thank you for using {app}.',
      },
    });
    const owned = await prisma.app.create({
      data: {
        workspaceId,
        store: Store.APP_STORE,
        storeAppId: `owned-${workspaceId}`,
        name: 'Owned',
        groupId: group.id,
        folderId: folder.id,
      },
    });
    const competitor = await prisma.app.create({
      data: {
        workspaceId,
        store: Store.APP_STORE,
        storeAppId: `rival-${workspaceId}`,
        name: 'Rival',
        isCompetitor: true,
        primaryAppId: owned.id,
      },
    });
    const snapshot = await prisma.appSnapshot.create({
      data: {
        appId: owned.id,
        title: 'Owned',
        description: 'stored listing',
        raw: {},
      },
    });
    await prisma.snapshotScreenshot.create({
      data: {
        snapshotId: snapshot.id,
        workspaceId,
        position: 1,
        url: `https://is1-ssl.mzstatic.com/image/thumb/${workspaceId}/1.jpg/392x696bb.jpg`,
        assetKey: `https://is1-ssl.mzstatic.com/image/thumb/${workspaceId}/1.jpg`,
        status: 'read',
        caption: 'Track every habit',
        recipe: 'ocr1:eng',
        readAt: new Date(),
      },
    });
    const keyword = await prisma.keyword.upsert({
      where: {
        text_store_country: {
          text: KEYWORD_TEXT,
          store: Store.APP_STORE,
          country: 'us',
        },
      },
      update: {},
      create: { text: KEYWORD_TEXT, store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: { appId: owned.id, keywordId: keyword.id, source: 'MANUAL' },
    });
    await prisma.keywordField.create({
      data: {
        appId: owned.id,
        workspaceId,
        localization: 'en-US',
        phrases: ['habit'],
      },
    });
    await prisma.appLocalization.create({
      data: {
        appId: owned.id,
        workspaceId,
        localization: 'es-MX',
        origin: 'manual',
      },
    });
    await prisma.listingTarget.create({
      data: {
        appId: owned.id,
        workspaceId,
        localization: 'en-US',
        slots: ['habit'],
      },
    });
    await prisma.keywordFieldSync.create({
      data: { appId: owned.id, workspaceId, version: '2.0', syncedAt: DAY },
    });
    await prisma.featuringSync.create({
      data: {
        appId: owned.id,
        workspaceId,
        submittedNominations: 1,
        promoFilled: 2,
        promoTotal: 3,
        readAt: DAY,
      },
    });
    await prisma.appSetup.create({
      data: { appId: owned.id, workspaceId, status: 'in_progress' },
    });
    await prisma.keywordRanking.create({
      data: {
        appId: owned.id,
        workspaceId,
        keywordId: keyword.id,
        date: DAY,
        position: 4,
      },
    });
    await prisma.categoryRank.create({
      data: {
        appId: owned.id,
        date: DAY,
        collection: 'TOP_FREE',
        genre: '6007',
        position: 12,
      },
    });
    const review = await prisma.review.create({
      data: {
        appId: owned.id,
        reviewId: `r-${workspaceId}`,
        score: 2,
        text: 'crashes on launch',
      },
    });
    await prisma.reviewReply.create({
      data: {
        reviewId: review.id,
        appId: owned.id,
        workspaceId,
        text: 'Sorry about the crash',
      },
    });
    await prisma.listingText.create({
      data: {
        appId: owned.id,
        field: 'description',
        text: 'stored listing',
        hash: 'a'.repeat(64),
      },
    });
    const change = await prisma.changeEvent.create({
      data: { appId: owned.id, field: 'title', before: 'a', after: 'b' },
    });
    await prisma.appAnnotation.create({
      data: { appId: owned.id, date: DAY, label: 'Release 5.21.0' },
    });
    await prisma.auditInsight.create({
      data: { appId: owned.id, model: 'gpt-4o', checks: {} },
    });
    await prisma.auditScore.create({
      data: {
        appId: owned.id,
        date: DAY,
        coveredWeight: 40,
        totalWeight: 100,
        factors: {},
      },
    });
    await prisma.keywordDiscovery.create({
      data: {
        appId: owned.id,
        workspaceId,
        keywordId: keyword.id,
        source: 'title',
        relevance: 90,
      },
    });
    await prisma.keywordInspection.create({
      data: { workspaceId, keywordId: keyword.id },
    });
    await prisma.suggestProbe.create({
      data: {
        appId: owned.id,
        term: 'habit',
        country: 'us',
        day: DAY,
        probe: 'a',
        results: [],
      },
    });
    const action = await prisma.actionItem.create({
      data: {
        workspaceId,
        appId: owned.id,
        rule: 'keyword.defend',
        category: 'keywords',
        store: Store.APP_STORE,
        country: 'us',
        fingerprint: `fp-${workspaceId}`,
        priority: 'high',
        impact: 50,
        formulaVersion: '1',
        evidence: {},
        lastSeenAt: new Date(),
      },
    });
    await prisma.actionEvent.create({
      data: {
        workspaceId,
        actionId: action.id,
        appId: owned.id,
        type: 'opened',
        actor: 'system',
        status: 'OPEN',
        priority: 'high',
        impact: 50,
      },
    });
    const aiCall = await prisma.aiCall.create({
      data: {
        workspaceId,
        userId: user.id,
        appId: owned.id,
        feature: 'actionExplanation',
        model: 'gpt-test',
        status: 'counted',
      },
    });
    const storeConnection = await prisma.storeConnection.create({
      data: {
        workspaceId,
        store: Store.APP_STORE,
        issuerId: `${workspaceId}-issuer`,
        keyId: 'ABCDEFGHIJ',
        keyFingerprint: '0123456789abcdef',
        credentialCiphertext: `v1.${workspaceId}.sealed`,
        createdByUserId: user.id,
      },
    });
    const reportRequest = await prisma.storeReportRequest.create({
      data: {
        workspaceId,
        connectionId: storeConnection.id,
        appId: owned.id,
        accessType: 'ONGOING',
      },
    });
    await prisma.storeReportInstance.create({
      data: {
        workspaceId,
        requestId: reportRequest.id,
        appId: owned.id,
        remoteId: `${workspaceId}-instance`,
        granularity: 'DAILY',
        processingDate: new Date('2026-10-01T00:00:00.000Z'),
        raw: Buffer.from('raw'),
        sizeInBytes: 3,
        segments: 1,
      },
    });
    await prisma.storeFunnelDay.create({
      data: {
        workspaceId,
        appId: owned.id,
        date: new Date('2026-09-30T00:00:00.000Z'),
        territory: 'United States',
        country: 'us',
        sourceType: 'search',
        pageType: 'productPage',
        impressions: 10,
        processingDate: new Date('2026-10-01T00:00:00.000Z'),
      },
    });
    await prisma.storeFunnelPageDay.create({
      data: {
        workspaceId,
        appId: owned.id,
        date: new Date('2026-09-30T00:00:00.000Z'),
        territory: 'United States',
        country: 'us',
        pageTitle: 'Summer sale',
        uniqueImpressions: 10,
        processingDate: new Date('2026-10-01T00:00:00.000Z'),
      },
    });
    await prisma.storeFunnelSearchTerm.create({
      data: {
        workspaceId,
        appId: owned.id,
        month: new Date('2026-09-01T00:00:00.000Z'),
        term: 'habit tracker',
        normalized: 'habit tracker',
        visitors: 10,
        acquisitions: 2,
        generation: '1',
      },
    });
    const webhook = await prisma.webhook.create({
      data: {
        workspaceId,
        url: `https://hooks.example.com/${workspaceId}`,
        events: ['rank.dropped'],
      },
    });
    const emailAlert = await prisma.emailAlert.create({
      data: {
        workspaceId,
        email: `alerts-${workspaceId}@deletion.example.com`,
        events: ['rank.dropped'],
      },
    });
    const delivery = await prisma.alertDelivery.create({
      data: {
        channel: 'webhook',
        webhookId: webhook.id,
        event: 'rank.dropped',
        status: 'delivered',
        attempt: 1,
      },
    });
    const alertEvent = await prisma.alertEvent.create({
      data: {
        workspaceId,
        event: 'rank.dropped',
        dedupeKey: `dedupe-${workspaceId}`,
        payload: {},
      },
    });
    await prisma.alertRelay.create({
      data: { alertEventId: alertEvent.id, workspaceId },
    });
    await prisma.chartFollow.create({
      data: {
        workspaceId,
        store: Store.APP_STORE,
        country: 'us',
        collection: 'free',
        genre: '6014',
        device: 'iphone',
      },
    });
    await prisma.billingEvent.create({
      data: {
        id: `evt-${workspaceId}`,
        type: 'customer.subscription.updated',
        workspaceId,
        createdAt: new Date(),
        payload: {},
        processedAt: new Date(),
      },
    });
    await prisma.supportAccess.create({
      data: {
        actorUserId: 'operator',
        actorEmail: 'operator@example.com',
        workspaceId,
        action: 'view',
      },
    });

    return {
      appId: owned.id,
      competitorId: competitor.id,
      groupId: group.id,
      folderId: folder.id,
      userId: user.id,
      tokenId: token.id,
      inviteId: invite.id,
      snapshotId: snapshot.id,
      keywordId: keyword.id,
      webhookId: webhook.id,
      emailAlertId: emailAlert.id,
      deliveryId: delivery.id,
      alertEventId: alertEvent.id,
      actionId: action.id,
      reviewId: review.id,
      changeId: change.id,
      aiCallId: aiCall.id,
      storeConnectionId: storeConnection.id,
    };
  }

  async function remaining(target: Seeded): Promise<Record<string, number>> {
    const [
      workspace,
      user,
      apiToken,
      workspaceInvite,
      appGroup,
      appFolder,
      apps,
      appSnapshot,
      listingText,
      snapshotScreenshot,
      trackedKeyword,
      keywordField,
      keywordFieldSync,
      featuringSync,
      appLocalization,
      listingTarget,
      appSetup,
      keywordRanking,
      categoryRank,
      chartFollow,
      review,
      reviewReply,
      reviewReplyTemplate,
      changeEvent,
      appAnnotation,
      auditInsight,
      auditScore,
      keywordDiscovery,
      keywordInspection,
      suggestProbe,
      actionItem,
      actionEvent,
      aiCall,
      storeConnection,
      storeReportRequest,
      storeReportInstance,
      storeFunnelDay,
      storeFunnelPageDay,
      storeFunnelSearchTerm,
      webhook,
      emailAlert,
      alertDelivery,
      alertEvent,
      alertRelay,
    ] = await Promise.all([
      prisma.workspace.count({ where: { id: WORKSPACE } }),
      prisma.user.count({ where: { id: target.userId } }),
      prisma.apiToken.count({ where: { id: target.tokenId } }),
      prisma.workspaceInvite.count({ where: { id: target.inviteId } }),
      prisma.appGroup.count({ where: { id: target.groupId } }),
      prisma.appFolder.count({ where: { id: target.folderId } }),
      prisma.app.count({
        where: { id: { in: [target.appId, target.competitorId] } },
      }),
      prisma.appSnapshot.count({ where: { id: target.snapshotId } }),
      prisma.listingText.count({ where: { appId: target.appId } }),
      prisma.snapshotScreenshot.count({
        where: { snapshotId: target.snapshotId },
      }),
      prisma.trackedKeyword.count({ where: { appId: target.appId } }),
      prisma.keywordField.count({ where: { appId: target.appId } }),
      prisma.keywordFieldSync.count({ where: { appId: target.appId } }),
      prisma.featuringSync.count({ where: { appId: target.appId } }),
      prisma.appLocalization.count({ where: { appId: target.appId } }),
      prisma.listingTarget.count({ where: { appId: target.appId } }),
      prisma.appSetup.count({ where: { appId: target.appId } }),
      prisma.keywordRanking.count({ where: { workspaceId: WORKSPACE } }),
      prisma.categoryRank.count({ where: { appId: target.appId } }),
      prisma.chartFollow.count({ where: { workspaceId: WORKSPACE } }),
      prisma.review.count({ where: { id: target.reviewId } }),
      prisma.reviewReply.count({ where: { reviewId: target.reviewId } }),
      prisma.reviewReplyTemplate.count({ where: { workspaceId: WORKSPACE } }),
      prisma.changeEvent.count({ where: { id: target.changeId } }),
      prisma.appAnnotation.count({ where: { appId: target.appId } }),
      prisma.auditInsight.count({ where: { appId: target.appId } }),
      prisma.auditScore.count({ where: { appId: target.appId } }),
      prisma.keywordDiscovery.count({ where: { appId: target.appId } }),
      prisma.keywordInspection.count({ where: { workspaceId: WORKSPACE } }),
      prisma.suggestProbe.count({ where: { appId: target.appId } }),
      prisma.actionItem.count({ where: { id: target.actionId } }),
      prisma.actionEvent.count({ where: { actionId: target.actionId } }),
      prisma.aiCall.count({ where: { id: target.aiCallId } }),
      prisma.storeConnection.count({ where: { id: target.storeConnectionId } }),
      prisma.storeReportRequest.count({ where: { appId: target.appId } }),
      prisma.storeReportInstance.count({ where: { appId: target.appId } }),
      prisma.storeFunnelDay.count({ where: { appId: target.appId } }),
      prisma.storeFunnelPageDay.count({ where: { appId: target.appId } }),
      prisma.storeFunnelSearchTerm.count({ where: { appId: target.appId } }),
      prisma.webhook.count({ where: { id: target.webhookId } }),
      prisma.emailAlert.count({ where: { id: target.emailAlertId } }),
      prisma.alertDelivery.count({ where: { id: target.deliveryId } }),
      prisma.alertEvent.count({ where: { id: target.alertEventId } }),
      prisma.alertRelay.count({
        where: { alertEventId: target.alertEventId },
      }),
    ]);

    return {
      Workspace: workspace,
      User: user,
      ApiToken: apiToken,
      WorkspaceInvite: workspaceInvite,
      AppGroup: appGroup,
      AppFolder: appFolder,
      App: apps,
      AppSnapshot: appSnapshot,
      ListingText: listingText,
      SnapshotScreenshot: snapshotScreenshot,
      TrackedKeyword: trackedKeyword,
      KeywordField: keywordField,
      KeywordFieldSync: keywordFieldSync,
      FeaturingSync: featuringSync,
      AppLocalization: appLocalization,
      ListingTarget: listingTarget,
      AppSetup: appSetup,
      KeywordRanking: keywordRanking,
      CategoryRank: categoryRank,
      ChartFollow: chartFollow,
      Review: review,
      ReviewReply: reviewReply,
      ReviewReplyTemplate: reviewReplyTemplate,
      ChangeEvent: changeEvent,
      AppAnnotation: appAnnotation,
      AuditInsight: auditInsight,
      AuditScore: auditScore,
      KeywordDiscovery: keywordDiscovery,
      KeywordInspection: keywordInspection,
      SuggestProbe: suggestProbe,
      ActionItem: actionItem,
      ActionEvent: actionEvent,
      AiCall: aiCall,
      StoreConnection: storeConnection,
      StoreReportRequest: storeReportRequest,
      StoreReportInstance: storeReportInstance,
      StoreFunnelDay: storeFunnelDay,
      StoreFunnelPageDay: storeFunnelPageDay,
      StoreFunnelSearchTerm: storeFunnelSearchTerm,
      Webhook: webhook,
      EmailAlert: emailAlert,
      AlertDelivery: alertDelivery,
      AlertEvent: alertEvent,
      AlertRelay: alertRelay,
    };
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(STRIPE_CLIENT)
      .useValue(stripe)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    await settleBootRegistration(app);
    deletion = app.get(AccountDeletionService);
    prisma = testDb();

    for (const workspaceId of [WORKSPACE, NEIGHBOUR]) {
      await prisma.workspace.deleteMany({ where: { id: workspaceId } });
      await prisma.billingEvent.deleteMany({
        where: { id: `evt-${workspaceId}` },
      });
      await prisma.supportAccess.deleteMany({ where: { workspaceId } });
    }
    await prisma.workspaceDeparture.deleteMany({});
    seeded = await seed(WORKSPACE);
    await seed(NEIGHBOUR);
  });

  afterAll(async () => {
    for (const workspaceId of [WORKSPACE, NEIGHBOUR]) {
      await prisma.workspace.deleteMany({ where: { id: workspaceId } });
      await prisma.billingEvent.deleteMany({
        where: { id: `evt-${workspaceId}` },
      });
      await prisma.supportAccess.deleteMany({ where: { workspaceId } });
    }
    await prisma.keyword.deleteMany({ where: { text: KEYWORD_TEXT } });
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
    restoreAuthEnv();
  });

  it('seeds a row in every tenant owned table before deleting', async () => {
    const counts = await remaining(seeded);

    expect(Object.values(counts).every((count) => count > 0)).toBe(true);
    expect(Object.keys(counts).sort()).toEqual([...TENANT_TABLES].sort());
  });

  it('erases nothing before the grace period ends', async () => {
    await prisma.workspace.update({
      where: { id: WORKSPACE },
      data: { deletionDueAt: new Date(Date.now() + 86_400_000) },
    });

    await expect(deletion.eraseDue()).resolves.toEqual([]);
    await expect(
      prisma.workspace.count({ where: { id: WORKSPACE } }),
    ).resolves.toBe(1);
  });

  it('removes every tenant owned row once the grace period has passed', async () => {
    await prisma.workspace.update({
      where: { id: WORKSPACE },
      data: {
        deletionDueAt: new Date(Date.now() - 1_000),
        billingCustomerId: CUSTOMER,
      },
    });
    sizesBeforeErasure = {
      members: await prisma.user.count({ where: { workspaceId: WORKSPACE } }),
      apps: await prisma.app.count({
        where: { workspaceId: WORKSPACE, isCompetitor: false },
      }),
      keywordMarkets: sumKeywordMarkets(
        (await keywordMarketsByWorkspace(prisma)).filter(
          (row) => row.workspaceId === WORKSPACE,
        ),
      ),
    };

    await expect(deletion.eraseDue()).resolves.toEqual([WORKSPACE]);
    expect(deletedCustomers).toEqual([CUSTOMER]);

    const counts = await remaining(seeded);
    expect(counts).toEqual(
      Object.fromEntries(Object.keys(counts).map((table) => [table, 0])),
    );
  });

  it('leaves the neighbouring workspace untouched', async () => {
    await expect(
      prisma.workspace.count({ where: { id: NEIGHBOUR } }),
    ).resolves.toBe(1);
    await expect(
      prisma.app.count({ where: { workspaceId: NEIGHBOUR } }),
    ).resolves.toBe(2);
    await expect(
      prisma.aiCall.count({ where: { workspaceId: NEIGHBOUR } }),
    ).resolves.toBe(1);
    await expect(
      prisma.storeConnection.count({ where: { workspaceId: NEIGHBOUR } }),
    ).resolves.toBe(1);
    await expect(
      prisma.storeFunnelDay.count({ where: { workspaceId: NEIGHBOUR } }),
    ).resolves.toBe(1);
    await expect(
      prisma.appLocalization.count({ where: { workspaceId: NEIGHBOUR } }),
    ).resolves.toBe(1);
    await expect(
      prisma.appSetup.count({ where: { workspaceId: NEIGHBOUR } }),
    ).resolves.toBe(1);
  });

  it('keeps the shared keyword row that other workspaces still track', async () => {
    await expect(
      prisma.keyword.count({ where: { text: KEYWORD_TEXT } }),
    ).resolves.toBe(1);
  });

  it('detaches the billing event rather than deleting the payment record', async () => {
    const event = await prisma.billingEvent.findUnique({
      where: { id: `evt-${WORKSPACE}` },
    });

    expect(event).not.toBeNull();
    expect(event?.workspaceId).toBeNull();
  });

  it('records the departure with nothing that names the workspace or a person', async () => {
    const departures = await prisma.workspaceDeparture.findMany();
    const today = new Date(new Date().toISOString().slice(0, 10));

    expect(departures).toHaveLength(1);
    expect(departures[0]).toEqual({
      id: expect.any(String) as string,
      erasedOn: today,
      createdOn: today,
      requestedOn: today,
      stage: 'no-plan',
      plan: 'free',
      everPaid: false,
      apps: sizesBeforeErasure.apps,
      keywordMarkets: sizesBeforeErasure.keywordMarkets,
      members: sizesBeforeErasure.members,
      reason: null,
    });
    expect(JSON.stringify(departures)).not.toContain(WORKSPACE);
    expect(departures[0]?.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(sizesBeforeErasure.apps).toBeGreaterThan(0);
    expect(sizesBeforeErasure.keywordMarkets).toBeGreaterThan(0);
  });

  it('keeps the support audit trail, which outlives the workspace', async () => {
    await expect(
      prisma.supportAccess.count({ where: { workspaceId: WORKSPACE } }),
    ).resolves.toBe(1);
  });

  describe('when erasure races the customer', () => {
    beforeEach(async () => {
      await prisma.workspace.deleteMany({ where: { id: RACED } });
      await prisma.billingEvent.deleteMany({ where: { id: `evt-${RACED}` } });
      await prisma.workspace.create({
        data: {
          id: RACED,
          name: RACED,
          deletionRequestedAt: new Date(Date.now() - 2_000),
          deletionRequestedBy: 'racer@example.com',
          deletionDueAt: new Date(Date.now() - 1_000),
        },
      });
      await prisma.billingEvent.create({
        data: {
          id: `evt-${RACED}`,
          type: 'customer.subscription.updated',
          workspaceId: RACED,
          createdAt: new Date(),
          payload: {},
          processedAt: new Date(),
        },
      });
    });

    afterEach(async () => {
      jest.restoreAllMocks();
      whileDeleting = () => Promise.resolve();
      await prisma.workspace.deleteMany({ where: { id: RACED } });
      await prisma.billingEvent.deleteMany({ where: { id: `evt-${RACED}` } });
    });

    it('spares a workspace whose deletion was cancelled after the due list was read', async () => {
      const service = app.get(PrismaService);
      jest
        .spyOn(service.workspace, 'findMany')
        .mockResolvedValueOnce([{ id: RACED }] as never);
      await prisma.workspace.update({
        where: { id: RACED },
        data: {
          deletionRequestedAt: null,
          deletionRequestedBy: null,
          deletionDueAt: null,
        },
      });

      await expect(deletion.eraseDue()).resolves.toEqual([]);

      await expect(
        prisma.workspace.count({ where: { id: RACED } }),
      ).resolves.toBe(1);
      await expect(
        prisma.billingEvent.findUnique({ where: { id: `evt-${RACED}` } }),
      ).resolves.toMatchObject({ workspaceId: RACED });
    });

    it('refuses a cancellation without waiting while stripe releases the workspace', async () => {
      await prisma.workspace.update({
        where: { id: RACED },
        data: { billingCustomerId: 'cus_deletion_raced' },
      });
      const context = app.get(WorkspaceContext);
      let cancellation: Promise<unknown> | undefined;
      let rowLockedDuringStripe: unknown;
      whileDeleting = async () => {
        rowLockedDuringStripe = await prisma.$transaction(
          (tx) =>
            tx.$queryRaw`SELECT "id" FROM "Workspace" WHERE "id" = ${RACED} FOR UPDATE NOWAIT`,
        );
        cancellation = context.run(RACED, () => deletion.cancel());
        await cancellation.catch(() => undefined);
      };

      await expect(deletion.eraseDue()).resolves.toEqual([RACED]);

      expect(deletedCustomers).toContain('cus_deletion_raced');
      expect(rowLockedDuringStripe).toEqual([{ id: RACED }]);
      await expect(cancellation).rejects.toBeInstanceOf(ConflictException);
      await expect(
        prisma.workspace.count({ where: { id: RACED } }),
      ).resolves.toBe(0);
    });

    it('releases the claim so the owner can still cancel when stripe is unreachable', async () => {
      await prisma.workspace.update({
        where: { id: RACED },
        data: { billingCustomerId: 'cus_deletion_unreachable' },
      });
      jest.spyOn(Logger.prototype, 'error').mockImplementation();
      whileDeleting = () => Promise.reject(new Error('stripe is down'));

      await expect(deletion.eraseDue()).resolves.toEqual([]);

      await expect(
        prisma.workspace.findUnique({
          where: { id: RACED },
          select: { erasureClaimedAt: true },
        }),
      ).resolves.toEqual({ erasureClaimedAt: null });
      await expect(
        app.get(WorkspaceContext).run(RACED, () => deletion.cancel()),
      ).resolves.toMatchObject({ scheduled: false });
    });

    it('leaves billing attached when the workspace delete fails', async () => {
      await prisma.$executeRawUnsafe(`
        CREATE OR REPLACE FUNCTION refuse_workspace_delete() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'deletion drill'; END;
        $$ LANGUAGE plpgsql;
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TRIGGER refuse_workspace_delete BEFORE DELETE ON "Workspace"
        FOR EACH ROW WHEN (OLD."id" = '${RACED}')
        EXECUTE FUNCTION refuse_workspace_delete();
      `);

      try {
        await expect(deletion.eraseDue()).rejects.toThrow();
      } finally {
        await prisma.$executeRawUnsafe(
          'DROP TRIGGER IF EXISTS refuse_workspace_delete ON "Workspace"',
        );
        await prisma.$executeRawUnsafe(
          'DROP FUNCTION IF EXISTS refuse_workspace_delete()',
        );
      }

      await expect(
        prisma.workspace.count({ where: { id: RACED } }),
      ).resolves.toBe(1);
      await expect(
        prisma.billingEvent.findUnique({ where: { id: `evt-${RACED}` } }),
      ).resolves.toMatchObject({ workspaceId: RACED });
    });
  });
});
