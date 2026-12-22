import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  ACTION_PRIORITIES,
  ActionOpenedPayload,
  ActionPriority,
} from '@asobeast/shared';
import { AlertOutbox } from '../alerts/alert-outbox';
import { Env } from '../config/env';
import {
  ActionOpenedAlerts,
  actionLink,
  meetsPriority,
} from './action-opened-alerts';
import { SurfacedDetection } from './action-steps';
import { ScoredDetection } from './action-writes';

const NOW = new Date('2026-07-30T03:10:00.000Z');
const FIRST_SEEN = new Date('2026-07-20T03:10:00.000Z');

const EVIDENCE = {
  rule: 'keyword.add_uncovered',
  opportunity: 66.5,
  indexedFields: ['title'],
  uncoveredFields: ['title'],
};

const surfaced = (
  detection: Partial<ScoredDetection> = {},
  reopened = false,
): SurfacedDetection => ({
  detection: {
    fingerprint: 'fp_1',
    appId: 'app_1',
    keywordId: 'kw_1',
    rule: 'keyword.add_uncovered',
    priority: 'high',
    impact: 71,
    ...detection,
  } as ScoredDetection,
  reopened,
});

const storedAction = (overrides: Record<string, unknown> = {}) => ({
  id: 'act_1',
  fingerprint: 'fp_1',
  rule: 'keyword.add_uncovered',
  evidence: EVIDENCE as unknown,
  country: 'de',
  firstSeenAt: FIRST_SEEN,
  app: {
    id: 'app_1',
    name: 'Budget',
    store: 'APP_STORE',
    country: 'us',
    iconUrl: 'https://cdn.example.com/icon.png',
  },
  keyword: { id: 'kw_1', text: 'budget planner' },
  ...overrides,
});

const alertsFor = (
  rows = [storedAction()],
  minimum: ActionPriority = 'high',
  webPublicUrl: string | undefined = undefined,
) => {
  const findMany = jest.fn(() => Promise.resolve(rows));
  const tx = {
    actionItem: { findMany },
  } as unknown as Prisma.TransactionClient;
  const recorded: ActionOpenedPayload[] = [];
  const recordAll = jest.fn(
    async (
      _tx: Prisma.TransactionClient,
      _subject: string,
      build: () => Promise<ActionOpenedPayload[]>,
    ) => {
      recorded.push(...(await build()));
    },
  );
  const alerts = new ActionOpenedAlerts(
    {
      get: jest.fn((key: keyof Env) =>
        key === 'ALERT_ACTIONS_MIN_PRIORITY' ? minimum : webPublicUrl,
      ),
    } as unknown as ConfigService<Env, true>,
    { recordAll } as unknown as AlertOutbox,
  );
  return {
    findMany,
    recordAll,
    recorded,
    record: (opened: SurfacedDetection[]) => alerts.record(tx, opened, NOW),
  };
};

describe('meetsPriority', () => {
  it('admits every priority at or above the minimum, at each setting', () => {
    const admitted = (minimum: ActionPriority): ActionPriority[] =>
      ACTION_PRIORITIES.filter((priority) => meetsPriority(priority, minimum));

    expect(admitted('critical')).toEqual(['critical']);
    expect(admitted('high')).toEqual(['critical', 'high']);
    expect(admitted('medium')).toEqual(['critical', 'high', 'medium']);
    expect(admitted('low')).toEqual([...ACTION_PRIORITIES]);
  });
});

describe('actionLink', () => {
  it('is null without a configured public url', () => {
    expect(actionLink(undefined, 'act_1')).toBeNull();
    expect(actionLink('', 'act_1')).toBeNull();
  });

  it('builds exactly one slash regardless of trailing slashes', () => {
    expect(actionLink('https://aso.example.com', 'act_1')).toBe(
      'https://aso.example.com/actions?action=act_1',
    );
    expect(actionLink('https://aso.example.com/', 'act_1')).toBe(
      'https://aso.example.com/actions?action=act_1',
    );
    expect(actionLink('https://aso.example.com///', 'act_1')).toBe(
      'https://aso.example.com/actions?action=act_1',
    );
  });
});

describe('ActionOpenedAlerts', () => {
  afterEach(() => jest.restoreAllMocks());

  it('never touches the outbox when nothing opened', async () => {
    const { record, recordAll, findMany } = alertsFor();

    await record([]);

    expect(recordAll).not.toHaveBeenCalled();
    expect(findMany).not.toHaveBeenCalled();
  });

  it('records a typed payload for a newly opened action', async () => {
    const { record, recorded } = alertsFor();

    await record([surfaced()]);

    expect(recorded).toEqual([
      {
        event: 'action.opened',
        occurredAt: NOW.toISOString(),
        app: {
          id: 'app_1',
          name: 'Budget',
          store: 'APP_STORE',
          country: 'us',
          iconUrl: 'https://cdn.example.com/icon.png',
        },
        action: {
          id: 'act_1',
          rule: 'keyword.add_uncovered',
          category: 'metadata',
          priority: 'high',
          impact: 71,
          firstSeenAt: FIRST_SEEN.toISOString(),
          reopened: false,
          country: 'de',
        },
        keyword: { id: 'kw_1', text: 'budget planner' },
        evidence: EVIDENCE,
        link: null,
      },
    ]);
  });

  it('marks a reopened action as reopened', async () => {
    const { record, recorded } = alertsFor();

    await record([surfaced({}, true)]);

    expect(recorded[0].action.reopened).toBe(true);
  });

  it('records every opened action of an app in one write', async () => {
    const { record, recorded, recordAll } = alertsFor([
      storedAction({ id: 'act_2', fingerprint: 'fp_2', keyword: null }),
      storedAction(),
    ]);

    await record([surfaced(), surfaced({ fingerprint: 'fp_2' })]);

    expect(recordAll).toHaveBeenCalledTimes(1);
    expect(recorded.map(({ action }) => action.id)).toEqual(['act_1', 'act_2']);
    expect(recorded[1].keyword).toBeNull();
  });

  it('withholds actions below the configured minimum priority', async () => {
    const { record, recordAll } = alertsFor([storedAction()], 'critical');

    await record([surfaced({ priority: 'high' })]);

    expect(recordAll).not.toHaveBeenCalled();
  });

  it('records every new action when the minimum is low', async () => {
    const { record, recorded } = alertsFor([storedAction()], 'low');

    await record([surfaced({ priority: 'low' })]);

    expect(recorded).toHaveLength(1);
  });

  it('includes an absolute deep link when the public url is set', async () => {
    const { record, recorded } = alertsFor(
      [storedAction()],
      'high',
      'https://aso.example.com/',
    );

    await record([surfaced()]);

    expect(recorded[0].link).toBe(
      'https://aso.example.com/actions?action=act_1',
    );
  });

  it('skips only the action whose stored evidence no longer parses', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
    const { record, recorded } = alertsFor([
      storedAction({ evidence: 'broken' }),
      storedAction({ id: 'act_2', fingerprint: 'fp_2' }),
    ]);

    await record([surfaced(), surfaced({ fingerprint: 'fp_2' })]);

    expect(recorded.map(({ action }) => action.id)).toEqual(['act_2']);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('act_1'));
  });

  it('skips an action whose row disappeared mid-flight', async () => {
    const { record, recorded } = alertsFor([]);

    await record([surfaced()]);

    expect(recorded).toEqual([]);
  });
});
