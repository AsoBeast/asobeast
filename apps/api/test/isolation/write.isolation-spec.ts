import { getQueueToken } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import type { EmailAlertItem } from '@asobeast/shared';
import { MailerService } from '../../src/alerts/mailer.service';
import { QUEUES } from '../../src/jobs/jobs.types';
import { AscReviewReplySync } from '../../src/store-connect/asc-review-reply-sync.service';
import type { AscReviewsApi } from '../../src/store-connect/asc-reviews-api';
import { StoreConnectionService } from '../../src/store-connect/store-connection.service';
import { asWorkspace } from '../helpers/tenancy';
import { clearRateLimitCounters } from '../obliterate-queues';
import {
  createIsolationFixture,
  IsolationFixture,
  SHARED_STORE_APP_ID,
} from './fixture';

describe('Write isolation', () => {
  let fixture: IsolationFixture;

  beforeAll(async () => {
    fixture = await createIsolationFixture();
  }, 60_000);

  afterAll(() => fixture.close());

  it('refuses a body that tries to name its own workspace', async () => {
    await fixture.a.agent
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/smuggled',
        events: ['rank.dropped'],
        workspaceId: fixture.b.id,
      })
      .expect(400);

    await expect(
      fixture.db.webhook.count({ where: { workspaceId: fixture.b.id } }),
    ).resolves.toBe(1);
  });

  it('saves the checklist goal and dismissal of the caller workspace only', async () => {
    await fixture.a.agent
      .patch('/workspace/checklist')
      .send({ goal: 'research_idea', dismissed: true })
      .expect(200);

    const [a, b] = await Promise.all(
      [fixture.a.id, fixture.b.id].map((id) =>
        fixture.db.workspace.findUniqueOrThrow({
          where: { id },
          select: { checklistGoal: true, checklistDismissedAt: true },
        }),
      ),
    );

    expect(a.checklistGoal).toBe('research_idea');
    expect(a.checklistDismissedAt).toBeInstanceOf(Date);
    expect(b).toEqual({ checklistGoal: null, checklistDismissedAt: null });
  });

  it('stamps the caller workspace on a create that names none', async () => {
    const created = await fixture.a.agent
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/scoped',
        events: ['rank.dropped'],
      })
      .expect(201);

    const row = await fixture.db.webhook.findUniqueOrThrow({
      where: { id: (created.body as { id: string }).id },
      select: { workspaceId: true },
    });

    expect(row.workspaceId).toBe(fixture.a.id);
  });

  it('answers 404 and changes nothing when updating another workspace webhook', async () => {
    const before = await fixture.db.webhook.findUniqueOrThrow({
      where: { id: fixture.b.webhookId },
    });

    await fixture.a.agent
      .patch(`/webhooks/${fixture.b.webhookId}`)
      .send({ url: 'https://hooks.example.com/hijacked' })
      .expect(404);

    const after = await fixture.db.webhook.findUniqueOrThrow({
      where: { id: fixture.b.webhookId },
    });
    expect(after.url).toBe(before.url);
  });

  it('answers 404 and leaves the row when deleting another workspace webhook', async () => {
    await fixture.a.agent
      .delete(`/webhooks/${fixture.b.webhookId}`)
      .expect(404);

    await expect(
      fixture.db.webhook.count({ where: { id: fixture.b.webhookId } }),
    ).resolves.toBe(1);
  });

  it('answers 404 when saving a reply on another workspace review', async () => {
    await fixture.b.agent
      .patch(
        `/apps/${fixture.a.appleAppId}/reviews/${fixture.a.reviewId}/reply`,
      )
      .send({ text: 'Hijacked reply' })
      .expect(404);

    await expect(fixture.db.reviewReply.count()).resolves.toBe(0);
  });

  it('answers 404 when marking reviews of another workspace as replied', async () => {
    await fixture.b.agent
      .post(`/apps/${fixture.a.appleAppId}/reviews/replied`)
      .send({ reviewIds: [fixture.a.reviewId], replied: true })
      .expect(404);
    await fixture.b.agent
      .post(`/apps/${fixture.b.appleAppId}/reviews/replied`)
      .send({ reviewIds: [fixture.a.reviewId], replied: true })
      .expect(404);

    await expect(fixture.db.reviewReply.count()).resolves.toBe(0);
  });

  it('answers 404 when previewing a draft listing of another workspace app', async () => {
    const response = await fixture.b.agent
      .post(`/apps/${fixture.a.appleAppId}/metadata/coverage-preview`)
      .send({ title: 'Hijacked title' });

    expect(response.status).toBe(404);
    expect(JSON.stringify(response.body)).not.toContain('Hijacked');
  });

  it('answers 404 when translating another workspace review', async () => {
    await fixture.b.agent
      .post(
        `/apps/${fixture.a.appleAppId}/reviews/${fixture.a.reviewId}/translation`,
      )
      .send({ language: 'es' })
      .expect(404);

    await expect(
      fixture.db.review.count({ where: { translatedAt: { not: null } } }),
    ).resolves.toBe(0);
  });

  it('answers 404 when posting or withdrawing the reply of another workspace review', async () => {
    const posted = {
      reviewId: fixture.a.reviewId,
      appId: fixture.a.appleAppId,
      workspaceId: fixture.a.id,
      text: 'Kept reply',
      postedAt: new Date('2026-10-20T08:00:00Z'),
      postedText: 'Kept reply',
      postState: 'pending',
      storeResponseId: 'response-a',
    };
    await fixture.db.reviewReply.create({ data: posted });
    const path = `/apps/${fixture.a.appleAppId}/reviews/${fixture.a.reviewId}/reply/post`;

    try {
      await fixture.b.agent.post(path).expect(404);
      await fixture.b.agent.delete(path).expect(404);

      await expect(
        fixture.db.reviewReply.findUniqueOrThrow({
          where: { reviewId: fixture.a.reviewId },
        }),
      ).resolves.toMatchObject({
        postedAt: posted.postedAt,
        storeResponseId: 'response-a',
      });
    } finally {
      await fixture.db.reviewReply.deleteMany({
        where: { reviewId: fixture.a.reviewId },
      });
    }
  });

  it('stores an App Store reply on the review of the syncing workspace only', async () => {
    const shared = {
      reviewId: 'shared-review',
      userName: 'sleepless',
      score: 1,
      title: 'Crashes',
      text: 'It closes on launch.',
      reviewedAt: new Date('2026-10-20T08:00:00Z'),
    };
    const [own, other] = await Promise.all(
      [fixture.a.appleAppId, fixture.b.appleAppId].map((appId) =>
        fixture.db.review.create({ data: { ...shared, appId } }),
      ),
    );
    const answeredReviews: AscReviewsApi['answeredReviews'] = () =>
      Promise.resolve({
        complete: true,
        reviews: [
          {
            id: 'asc-shared',
            rating: shared.score,
            title: shared.title,
            body: shared.text,
            reviewerNickname: shared.userName,
            createdDate: shared.reviewedAt.toISOString(),
            territory: 'USA',
            reply: {
              responseId: 'response-shared',
              text: 'Fixed in 3.5.',
              repliedAt: new Date('2026-10-21T08:00:00Z'),
              state: 'PUBLISHED',
            },
          },
        ],
      });
    const opened = jest
      .spyOn(
        fixture.app.get(StoreConnectionService, { strict: false }),
        'openAppStoreReviews',
      )
      .mockResolvedValue({
        id: 'connection-a',
        status: 'active',
        reportAccess: 'unknown',
        replyAccess: 'unknown',
        lastError: null,
        api: { answeredReviews } as AscReviewsApi,
      });

    try {
      await asWorkspace(
        fixture.app,
        () =>
          fixture.app
            .get(AscReviewReplySync, { strict: false })
            .run(new Set([SHARED_STORE_APP_ID])),
        fixture.a.id,
      );

      await expect(
        fixture.db.review.findUniqueOrThrow({ where: { id: own.id } }),
      ).resolves.toMatchObject({
        replyText: 'Fixed in 3.5.',
        storeReviewId: 'asc-shared',
      });
      await expect(
        fixture.db.review.findUniqueOrThrow({ where: { id: other.id } }),
      ).resolves.toEqual(other);
    } finally {
      opened.mockRestore();
      await fixture.db.review.deleteMany({
        where: { id: { in: [own.id, other.id] } },
      });
    }
  });

  it('answers 404 and leaves the row when deleting another workspace app', async () => {
    await fixture.a.agent.delete(`/apps/${fixture.b.appleAppId}`).expect(404);

    await expect(
      fixture.db.app.count({ where: { id: fixture.b.appleAppId } }),
    ).resolves.toBe(1);
  });

  it('answers 404 when updating another workspace action', async () => {
    const eventsBefore = await fixture.db.actionEvent.count();
    await fixture.a.agent
      .patch(`/actions/${fixture.b.actionId}`)
      .send({ status: 'DISMISSED' })
      .expect(404);

    const after = await fixture.db.actionItem.findUniqueOrThrow({
      where: { id: fixture.b.actionId },
      select: { status: true },
    });
    expect(after.status).toBe('OPEN');
    await expect(fixture.db.actionEvent.count()).resolves.toBe(eventsBefore);
  });

  it('reports another workspace action as missing in a bulk update', async () => {
    const response = await fixture.a.agent
      .patch('/actions')
      .send({ ids: [fixture.b.actionId], status: 'DISMISSED' })
      .expect(200);

    expect(response.body).toEqual({
      items: [],
      missing: [fixture.b.actionId],
      conflicts: [],
    });
    const after = await fixture.db.actionItem.findUniqueOrThrow({
      where: { id: fixture.b.actionId },
      select: { status: true },
    });
    expect(after.status).toBe('OPEN');
  });

  it('refuses to attach a competitor to another workspace app', async () => {
    const before = await fixture.db.app.count({
      where: { primaryAppId: fixture.b.appleAppId },
    });

    await fixture.a.agent
      .post(`/apps/${fixture.b.appleAppId}/competitors`)
      .send({ url: 'https://apps.apple.com/us/app/rival/id999999999' })
      .expect(404);

    await expect(
      fixture.db.app.count({ where: { primaryAppId: fixture.b.appleAppId } }),
    ).resolves.toBe(before);
  });

  it('refuses to add a keyword to another workspace app', async () => {
    await fixture.a.agent
      .post(`/apps/${fixture.b.appleAppId}/keywords`)
      .send({ keywords: ['smuggled phrase'] })
      .expect(404);

    await expect(
      fixture.db.trackedKeyword.count({
        where: {
          app: { workspaceId: fixture.b.id },
          keyword: { text: 'smuggled phrase' },
        },
      }),
    ).resolves.toBe(0);
  });

  it('fails a mixed-ownership link outright rather than partially applying', async () => {
    await fixture.a.agent
      .post(`/apps/${fixture.a.appleAppId}/link`)
      .send({ appId: fixture.b.playAppId })
      .expect(404);

    const [ours, theirs] = await Promise.all([
      fixture.db.app.findUniqueOrThrow({
        where: { id: fixture.a.appleAppId },
        select: { groupId: true },
      }),
      fixture.db.app.findUniqueOrThrow({
        where: { id: fixture.b.playAppId },
        select: { groupId: true },
      }),
    ]);
    expect(ours.groupId).toBeNull();
    expect(theirs.groupId).toBeNull();
    await expect(fixture.db.appGroup.count()).resolves.toBe(0);
  });

  it('refuses to remove a competitor through another workspace app', async () => {
    await fixture.a.agent
      .delete(
        `/apps/${fixture.b.appleAppId}/competitors/${fixture.b.competitorId}`,
      )
      .expect(404);

    await expect(
      fixture.db.app.count({ where: { id: fixture.b.competitorId } }),
    ).resolves.toBe(1);
  });

  it("never tracks or dismisses another workspace's keyword discoveries", async () => {
    const foreign = [fixture.b.discoveryKeywordId];

    await expect(
      fixture.a.agent
        .post(`/apps/${fixture.a.appleAppId}/keyword-discoveries/track`)
        .send({ keywordIds: foreign })
        .expect(200),
    ).resolves.toMatchObject({ body: { tracked: 0, skipped: 0 } });
    await expect(
      fixture.a.agent
        .post(`/apps/${fixture.a.appleAppId}/keyword-discoveries/dismiss`)
        .send({ keywordIds: foreign })
        .expect(200),
    ).resolves.toMatchObject({ body: { dismissed: 0 } });
    for (const [method, action, body] of [
      ['post', 'track', { keywordIds: foreign }],
      ['post', 'dismiss', { keywordIds: foreign }],
      ['post', 'refresh', {}],
      ['patch', 'settings', { autoTrackRanked: true }],
    ] as const) {
      await fixture.a.agent[method](
        `/apps/${fixture.b.appleAppId}/keyword-discoveries/${action}`,
      )
        .send(body)
        .expect(404);
    }

    await expect(
      fixture.db.keywordDiscovery.findUniqueOrThrow({
        where: {
          appId_keywordId: {
            appId: fixture.b.appleAppId,
            keywordId: fixture.b.discoveryKeywordId,
          },
        },
      }),
    ).resolves.toMatchObject({ dismissedAt: null, queuedAt: null });
    await expect(
      fixture.db.app.findUniqueOrThrow({ where: { id: fixture.b.appleAppId } }),
    ).resolves.toMatchObject({ autoTrackRanked: false });
    await expect(
      fixture.db.trackedKeyword.count({
        where: { keywordId: fixture.b.discoveryKeywordId },
      }),
    ).resolves.toBe(0);
  });

  it('refuses to write the keyword field of another workspace app', async () => {
    await fixture.a.agent
      .put(`/apps/${fixture.b.appleAppId}/keyword-field`)
      .send({ text: 'smuggled,field' })
      .expect(404);
  });

  it('refuses to read or save the target keywords of another workspace app', async () => {
    const path = `/apps/${fixture.b.appleAppId}/localizations/en-US/targets`;

    await fixture.a.agent.get(path).expect(404);
    await fixture.a.agent
      .put(path)
      .send({ slots: ['smuggled target'] })
      .expect(404);

    await expect(
      fixture.db.listingTarget.findUniqueOrThrow({
        where: {
          appId_localization: {
            appId: fixture.b.appleAppId,
            localization: 'en-US',
          },
        },
        select: { slots: true },
      }),
    ).resolves.toEqual({ slots: [`${fixture.b.id} target`] });
  });

  it('refuses to add a localization to another workspace app', async () => {
    await fixture.a.agent
      .post(`/apps/${fixture.a.appleAppId}/localizations`)
      .send({ localization: 'fr' })
      .expect(201);

    await fixture.a.agent
      .post(`/apps/${fixture.b.appleAppId}/localizations`)
      .send({ localization: 'fr' })
      .expect(404);

    await expect(
      fixture.db.appLocalization.count({
        where: { appId: fixture.b.appleAppId, localization: 'fr' },
      }),
    ).resolves.toBe(0);
  });

  it('refuses to remove a localization of another workspace app', async () => {
    await fixture.a.agent
      .delete(`/apps/${fixture.b.appleAppId}/localizations/es-MX`)
      .expect(404);

    await expect(
      fixture.db.appLocalization.count({
        where: { appId: fixture.b.appleAppId, localization: 'es-MX' },
      }),
    ).resolves.toBe(1);

    await fixture.a.agent
      .delete(`/apps/${fixture.a.appleAppId}/localizations/es-MX`)
      .expect(204);
  });

  it('flushes only the caller outbox and reports only its own counts', async () => {
    for (const workspace of [fixture.a, fixture.b]) {
      await fixture.db.alertEvent.create({
        data: {
          workspaceId: workspace.id,
          event: 'metadata.changed',
          appId: workspace.appleAppId,
          dedupeKey: `${workspace.id}-manual-flush`,
          payload: {
            event: 'metadata.changed',
            occurredAt: new Date().toISOString(),
            app: { id: workspace.appleAppId, name: workspace.id },
            changes: [{ field: 'title', before: 'Old', after: workspace.id }],
          },
        },
      });
    }

    const response = await fixture.a.agent.post('/alerts/flush').expect(201);

    expect(response.body).toMatchObject({ flushed: 1 });
    await expect(
      fixture.db.alertEvent.count({
        where: { workspaceId: fixture.b.id, flushedAt: { not: null } },
      }),
    ).resolves.toBe(0);
  });

  it('queues an action run that names only the caller workspace', async () => {
    const response = await fixture.a.agent.post('/actions/run').expect(202);

    const { jobId } = response.body as { jobId: string };
    const job = await fixture.app
      .get<Queue>(getQueueToken(QUEUES.PIPELINE), { strict: false })
      .getJob(jobId);

    expect((job?.data as { workspaceId: string }).workspaceId).toBe(
      fixture.a.id,
    );
    expect(job?.deduplicationId).toContain(fixture.a.id);
    expect(job?.deduplicationId).not.toContain(fixture.b.id);
  });

  it('cannot move a user into another workspace through any account route', async () => {
    const before = await fixture.db.user.findUniqueOrThrow({
      where: { id: fixture.a.userId },
      select: { timeZone: true },
    });
    await fixture.a.agent
      .post('/auth/password')
      .send({
        current: 'supersecret1',
        next: 'supersecret2',
        workspaceId: fixture.b.id,
      })
      .expect(400);

    await fixture.a.agent
      .post('/auth/password')
      .send({ current: 'supersecret1', next: 'supersecret2' })
      .expect(200);

    await fixture.a.agent
      .patch('/auth/me/preferences')
      .send({ timeZone: 'UTC', workspaceId: fixture.b.id })
      .expect(400);

    const user = await fixture.db.user.findUniqueOrThrow({
      where: { id: fixture.a.userId },
      select: { workspaceId: true, timeZone: true },
    });
    expect(user.workspaceId).toBe(fixture.a.id);
    expect(user.timeZone).toBe(before.timeZone);
    await expect(
      fixture.db.user.count({
        where: { workspaceId: fixture.b.id, timeZone: { not: null } },
      }),
    ).resolves.toBe(0);
  });

  it('writes a time preference to the caller alone', async () => {
    await fixture.a.agent
      .patch('/auth/me/preferences')
      .send({ timeZone: 'Europe/Warsaw', clockFormat: '24h' })
      .expect(200);

    await expect(
      fixture.db.user.findUniqueOrThrow({
        where: { id: fixture.a.userId },
        select: { timeZone: true, clockFormat: true },
      }),
    ).resolves.toEqual({ timeZone: 'Europe/Warsaw', clockFormat: '24h' });
    await expect(
      fixture.db.user.count({
        where: {
          workspaceId: fixture.b.id,
          OR: [{ timeZone: { not: null } }, { clockFormat: { not: null } }],
        },
      }),
    ).resolves.toBe(0);
  });

  it('asks the verified owner of another workspace to confirm like any stranger', async () => {
    const mailer = fixture.app.get(MailerService);
    const spies = [
      jest.spyOn(mailer, 'enabled', 'get').mockReturnValue(true),
      jest
        .spyOn(mailer, 'origin', 'get')
        .mockReturnValue('https://app.example.test'),
    ];
    const sendAccountMail = jest
      .spyOn(mailer, 'sendAccountMail')
      .mockResolvedValue(undefined);
    await fixture.db.user.update({
      where: { id: fixture.a.userId },
      data: { emailVerifiedAt: new Date() },
    });

    try {
      const created = await fixture.b.agent
        .post('/email-alerts')
        .send({ email: fixture.a.email, events: ['rank.dropped'] })
        .expect(201);
      const alert = created.body as EmailAlertItem;

      expect(alert.confirmed).toBe(false);
      expect(sendAccountMail).toHaveBeenCalledTimes(1);
      expect(sendAccountMail).toHaveBeenCalledWith(
        expect.objectContaining({ to: fixture.a.email }),
      );
    } finally {
      await fixture.db.emailAlert.deleteMany({
        where: { workspaceId: fixture.b.id, email: fixture.a.email },
      });
      for (const spy of spies) spy.mockRestore();
      sendAccountMail.mockRestore();
      await fixture.db.user.update({
        where: { id: fixture.a.userId },
        data: { emailVerifiedAt: null },
      });
      await clearRateLimitCounters(fixture.app);
    }
  });

  it('answers 404 and leaves the row when reading or deleting another workspace annotation', async () => {
    const created = await fixture.a.agent
      .post(`/apps/${fixture.a.appleAppId}/annotations`)
      .send({ date: '2026-10-20', label: 'Release 5.30.0' })
      .expect(201);
    const annotationId = (created.body as { id: string }).id;

    await fixture.b.agent
      .get(`/apps/${fixture.a.appleAppId}/annotations`)
      .expect(404);
    await fixture.b.agent
      .delete(`/apps/${fixture.a.appleAppId}/annotations/${annotationId}`)
      .expect(404);

    await expect(
      fixture.db.appAnnotation.count({ where: { id: annotationId } }),
    ).resolves.toBe(1);
  });

  it('keeps a keyword inspection out of another workspace', async () => {
    const created = await fixture.a.agent
      .post('/keyword-inspections')
      .send({ keyword: 'isolation probe', store: 'APP_STORE', country: 'us' })
      .expect(202);
    const inspectionId = (created.body as { id: string }).id;

    try {
      await fixture.b.agent
        .get(`/keyword-inspections/${inspectionId}`)
        .expect(404);
      await fixture.b.agent
        .delete(`/keyword-inspections/${inspectionId}`)
        .expect(404);
      const listed = await fixture.b.agent
        .get('/keyword-inspections')
        .expect(200);
      expect(
        (listed.body as { items: Array<{ id: string }> }).items.map(
          (item) => item.id,
        ),
      ).not.toContain(inspectionId);
      const repeated = await fixture.b.agent
        .post('/keyword-inspections')
        .send({ keyword: 'isolation probe', store: 'APP_STORE', country: 'us' })
        .expect(202);
      expect((repeated.body as { id: string }).id).not.toBe(inspectionId);

      await expect(
        fixture.db.keywordInspection.count({ where: { id: inspectionId } }),
      ).resolves.toBe(1);
    } finally {
      await fixture.db.keywordInspection.deleteMany({
        where: { keyword: { text: 'isolation probe' } },
      });
      await clearRateLimitCounters(fixture.app);
    }
  });

  it('keeps an app folder out of another workspace', async () => {
    await fixture.a.agent
      .patch(`/app-folders/${fixture.b.folderId}`)
      .send({ name: 'Hacked' })
      .expect(404);

    await fixture.a.agent
      .delete(`/app-folders/${fixture.b.folderId}`)
      .expect(404);

    await fixture.a.agent
      .put(`/apps/${fixture.a.appleAppId}/folder`)
      .send({ folderId: fixture.b.folderId })
      .expect(404);

    await fixture.a.agent
      .put(`/apps/${fixture.b.appleAppId}/folder`)
      .send({ folderId: fixture.a.folderId })
      .expect(404);

    const bFolder = await fixture.db.appFolder.findUniqueOrThrow({
      where: { id: fixture.b.folderId },
    });
    expect(bFolder.name).toBe(`${fixture.b.id} folder`);
  });

  it('keeps a reply template out of another workspace', async () => {
    const path = `/review-reply-templates/${fixture.b.replyTemplateId}`;
    const before = await fixture.db.reviewReplyTemplate.findUniqueOrThrow({
      where: { id: fixture.b.replyTemplateId },
    });

    await fixture.a.agent.patch(path).send({ name: 'Hacked' }).expect(404);
    await fixture.a.agent.delete(path).expect(404);
    const sameName = await fixture.a.agent
      .post('/review-reply-templates')
      .send({ name: before.name, text: 'Thank you!' })
      .expect(201);

    expect(
      await fixture.db.reviewReplyTemplate.findUniqueOrThrow({
        where: { id: fixture.b.replyTemplateId },
      }),
    ).toEqual(before);
    await fixture.a.agent
      .delete(`/review-reply-templates/${(sameName.body as { id: string }).id}`)
      .expect(204);
  });
});
