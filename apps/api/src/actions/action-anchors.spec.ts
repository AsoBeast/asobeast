import { PrismaService } from '../prisma/prisma.service';
import {
  ANCHOR_MAX_DAYS,
  anchorExpired,
  anchorOf,
  ANCHORED_RULES,
  loadAnchors,
  RANK_ANCHOR_MAX_DAYS,
} from './action-anchors';
import { actionFingerprint, FingerprintInput } from './action-fingerprint';
import { contextApp } from './rules/rule-context.fixture';

const NOW = new Date('2026-07-30T03:00:00.000Z');

const daysAgo = (days: number): string =>
  new Date(NOW.getTime() - days * 86_400_000).toISOString().slice(0, 10);

const SUBJECT: FingerprintInput = {
  rule: 'rank.investigate_unexplained_drop',
  appId: 'app_1',
  store: 'APP_STORE',
  country: 'us',
  keywordId: null,
  discriminator: null,
};

const appAnchoredSince = (since: string) =>
  contextApp({
    anchors: new Map([[actionFingerprint(SUBJECT), { since, evidence: {} }]]),
  });

describe('loadAnchors', () => {
  const rows = [
    {
      appId: 'app_1',
      fingerprint: 'open',
      firstSeenAt: new Date('2026-07-01T10:00:00.000Z'),
      evidence: { since: '2026-07-10', visibilityBefore: 63.1 },
    },
    {
      appId: 'app_1',
      fingerprint: 'snoozed',
      firstSeenAt: new Date('2026-07-02T10:00:00.000Z'),
      evidence: { visibilityBefore: 50 },
    },
    {
      appId: 'app_2',
      fingerprint: 'done',
      firstSeenAt: new Date('2026-07-03T10:00:00.000Z'),
      evidence: { since: 'not a day' },
    },
  ];
  const prisma = {
    actionItem: { findMany: jest.fn(() => Promise.resolve(rows)) },
  };

  it('reads the held rows of the anchored rules', async () => {
    const anchors = await loadAnchors(prisma as unknown as PrismaService, [
      'app_1',
      'app_2',
    ]);

    expect(prisma.actionItem.findMany).toHaveBeenCalledWith({
      where: {
        appId: { in: ['app_1', 'app_2'] },
        rule: { in: [...ANCHORED_RULES] },
        OR: [
          { status: { in: ['OPEN', 'SNOOZED'] } },
          { status: 'DONE', verifiedAt: null },
        ],
      },
      select: {
        appId: true,
        fingerprint: true,
        firstSeenAt: true,
        evidence: true,
      },
    });
    expect(anchors.get('app_1')?.get('open')).toEqual({
      since: '2026-07-10',
      evidence: rows[0].evidence,
    });
    expect(anchors.get('app_1')?.get('snoozed')?.since).toBe('2026-07-02');
    expect(anchors.get('app_2')?.get('done')?.since).toBe('2026-07-03');
  });
});

describe('anchorOf', () => {
  it('finds no anchor for a fingerprint the app does not hold', () => {
    expect(anchorOf(contextApp(), SUBJECT, NOW, ANCHOR_MAX_DAYS)).toBeNull();
  });

  it('keeps an anchor for six weeks', () => {
    expect(
      anchorOf(appAnchoredSince(daysAgo(42)), SUBJECT, NOW, ANCHOR_MAX_DAYS),
    ).toEqual({ since: daysAgo(42), evidence: {} });
    expect(
      anchorOf(appAnchoredSince(daysAgo(43)), SUBJECT, NOW, ANCHOR_MAX_DAYS),
    ).toBeNull();
  });

  it('keeps a rank anchor for twenty seven days', () => {
    expect(
      anchorOf(
        appAnchoredSince(daysAgo(27)),
        SUBJECT,
        NOW,
        RANK_ANCHOR_MAX_DAYS,
      ),
    ).not.toBeNull();
    expect(
      anchorOf(
        appAnchoredSince(daysAgo(28)),
        SUBJECT,
        NOW,
        RANK_ANCHOR_MAX_DAYS,
      ),
    ).toBeNull();
  });
});

describe('anchorExpired', () => {
  it('expires the day after the limit', () => {
    const anchor = (days: number) => ({ since: daysAgo(days), evidence: {} });

    expect(anchorExpired(anchor(42), NOW, ANCHOR_MAX_DAYS)).toBe(false);
    expect(anchorExpired(anchor(43), NOW, ANCHOR_MAX_DAYS)).toBe(true);
    expect(anchorExpired(anchor(27), NOW, RANK_ANCHOR_MAX_DAYS)).toBe(false);
    expect(anchorExpired(anchor(28), NOW, RANK_ANCHOR_MAX_DAYS)).toBe(true);
  });
});
