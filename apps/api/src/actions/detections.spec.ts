import { ActionRule } from '@asobeast/shared';
import { Store } from '@prisma/client';
import { ActionContext } from './action-context';
import { NO_TERMS } from './action-impact';
import { ActionDetector, DetectedAction } from './action-rule';
import {
  dedupeByFingerprint,
  runDetectors,
  runDetectorsInTurns,
  scoreDetection,
  wasEvaluated,
} from './detections';
import { DEFEND_WINDOW_DAYS } from './rules/keyword-defend';
import {
  actionContext,
  contextApp,
  detectedAction,
} from './rules/rule-context.fixture';
import { dateDaysAgo } from './rules/window';

const mockDetectors: ActionDetector[] = [];

jest.mock('./action-rule', () => ({
  get ACTION_DETECTORS() {
    return mockDetectors;
  },
}));

const NOW = new Date('2026-12-09T12:00:00.000Z');

const contextOf = (changedAt: Date | null, delisted = false): ActionContext =>
  actionContext([contextApp({ delisted })], {
    searchRevisionChanges: new Map<Store, Date[]>(
      changedAt ? [['APP_STORE', [changedAt]]] : [],
    ),
  });

const run = (context: ActionContext, detection: DetectedAction) => {
  mockDetectors.splice(0, mockDetectors.length, {
    rule: detection.rule,
    detect: () => [detection],
  });
  return runDetectors(context, NOW, () => undefined).detections[0];
};

describe('runDetectors across a store search change', () => {
  const defend = detectedAction('keyword.defend');

  it('holds a defend detection with a change inside its window', () => {
    const held = run(contextOf(NOW), defend);
    const live = run(contextOf(null), defend);

    expect(held.withheld).toBe(true);
    expect(held.terms).toEqual(NO_TERMS);
    expect(scoreDetection(held).fingerprint).toBe(
      scoreDetection(live).fingerprint,
    );
  });

  it('keeps a defend detection live with the change outside its window', () => {
    const outside = new Date(
      `${dateDaysAgo(NOW, DEFEND_WINDOW_DAYS)}T00:00:00Z`,
    );

    expect(run(contextOf(outside), defend).withheld).toBeUndefined();
  });

  it.each([
    'keyword.add_uncovered',
    'metadata.fix_lint',
    'rank.investigate_drop',
  ] as const)('keeps %s live with a change today', (rule) => {
    expect(run(contextOf(NOW), detectedAction(rule)).withheld).toBeUndefined();
  });

  it('still holds a detection of a delisted app', () => {
    expect(
      run(contextOf(null, true), detectedAction('keyword.add_uncovered'))
        .withheld,
    ).toBe(true);
  });
});

describe('runDetectors on an audit scored before the subtitle went unread', () => {
  const weak = (factorId: string) => {
    const detection = detectedAction('audit.fix_factor');
    return {
      ...detection,
      evidence: { ...detection.evidence, rule: 'audit.fix_factor', factorId },
    } as DetectedAction;
  };
  const withheld = (factorId: string, subtitleUnread: boolean) =>
    run(actionContext([contextApp({ subtitleUnread })]), weak(factorId))
      .withheld;

  it('holds the subtitle factor and no other', () => {
    expect(withheld('subtitle', true)).toBe(true);
    expect(withheld('subtitle', false)).toBeUndefined();
    expect(withheld('title', true)).toBeUndefined();
  });
});

const RULE: ActionRule = 'keyword.add_uncovered';

const scored = (overrides: Partial<DetectedAction> = {}) =>
  scoreDetection(detectedAction(RULE, overrides));

const strength = (value: number) => ({
  terms: { reach: value, severity: value, confidence: value },
});

const held = scored({
  withheld: true,
  terms: { reach: 0, severity: 0, confidence: 0 },
});

describe('dedupeByFingerprint', () => {
  it('keeps the higher impact of two live detections', () => {
    const weak = scored(strength(0.4));
    const strong = scored(strength(0.8));
    expect(strong.impact).toBeGreaterThan(weak.impact);

    expect(dedupeByFingerprint([weak, strong])).toEqual({
      kept: [strong],
      dropped: 1,
    });
  });

  it('keeps a live detection over a withheld one that came first', () => {
    const live = scored(strength(0.4));
    expect(dedupeByFingerprint([held, live]).kept).toEqual([live]);
  });

  it('keeps a strong live detection whatever the order', () => {
    const live = scored(strength(0.9));
    expect(dedupeByFingerprint([live, held]).kept).toEqual([live]);
    expect(dedupeByFingerprint([held, live]).kept).toEqual([live]);
  });

  it('keeps the earlier of two live detections of equal impact', () => {
    const first = scored({ evidence: { ...detectedAction(RULE).evidence } });
    const second = scored();
    expect(dedupeByFingerprint([first, second]).kept[0]).toBe(first);
  });

  it('keeps distinct fingerprints in their order', () => {
    const detections = [
      scored({ keywordId: 'kw_1' }),
      scored({ keywordId: 'kw_2' }),
      scored({ keywordId: 'kw_3' }),
    ];
    expect(dedupeByFingerprint(detections)).toEqual({
      kept: detections,
      dropped: 0,
    });
  });

  it('keeps the place of the first appearance when the winner comes later', () => {
    const weak = scored({ keywordId: 'kw_1', ...strength(0.4) });
    const other = scored({ keywordId: 'kw_2' });
    const strong = scored({ keywordId: 'kw_1', ...strength(0.8) });
    expect(dedupeByFingerprint([weak, other, strong]).kept).toEqual([
      strong,
      other,
    ]);
  });
});

describe('runDetectors per app', () => {
  const twoApps = () =>
    actionContext([contextApp({ id: 'a' }), contextApp({ id: 'b' })]);

  it.each([
    ['at once', runDetectors],
    ['in turns', runDetectorsInTurns],
  ])('keeps the other apps of a rule that throws, %s', async (_, detectAll) => {
    const failure = new Error('bad data');
    mockDetectors.splice(0, mockDetectors.length, {
      rule: 'keyword.defend',
      detect: (context) => {
        if (context.apps[0].id === 'b') throw failure;
        return [detectedAction('keyword.defend', { appId: 'a' })];
      },
    });
    const onRuleError = jest.fn();

    const { detections, evaluated } = await detectAll(
      twoApps(),
      NOW,
      onRuleError,
    );

    expect(detections.map((detection) => detection.appId)).toEqual(['a']);
    expect(wasEvaluated(evaluated, 'keyword.defend', 'a')).toBe(true);
    expect(wasEvaluated(evaluated, 'keyword.defend', 'b')).toBe(false);
    expect(onRuleError).toHaveBeenCalledTimes(1);
    expect(onRuleError).toHaveBeenCalledWith('keyword.defend', failure, 'b');
  });

  it('hands each detector one app at a time', () => {
    const seen: string[][] = [];
    mockDetectors.splice(0, mockDetectors.length, {
      rule: 'keyword.defend',
      detect: (context) => {
        seen.push(context.apps.map((app) => app.id));
        return [];
      },
    });

    runDetectors(twoApps(), NOW, () => undefined);

    expect(seen).toEqual([['a'], ['b']]);
  });

  it('hands every rule the same context of an app', () => {
    const seen: ActionContext[] = [];
    const recorder = (rule: ActionRule): ActionDetector => ({
      rule,
      detect: (context) => {
        seen.push(context);
        return [];
      },
    });
    mockDetectors.splice(
      0,
      mockDetectors.length,
      recorder('keyword.defend'),
      recorder('keyword.prune'),
    );

    runDetectors(twoApps(), NOW, () => undefined);

    expect(seen).toHaveLength(4);
    expect(seen[2]).toBe(seen[0]);
    expect(seen[3]).toBe(seen[1]);
  });
});

describe('runDetectorsInTurns', () => {
  const orderedRun = async (rules: ActionRule[], appIds: string[]) => {
    const order: string[] = [];
    mockDetectors.splice(
      0,
      mockDetectors.length,
      ...rules.map((rule) => ({
        rule,
        detect: (context: ActionContext) => {
          order.push(`${rule} ${context.apps[0].id}`);
          return [];
        },
      })),
    );
    setImmediate(() => order.push('request'));
    await runDetectorsInTurns(
      actionContext(appIds.map((id) => contextApp({ id }))),
      NOW,
      () => undefined,
    );
    return order;
  };

  it('lets waiting work run between two apps of one rule', async () => {
    expect(await orderedRun(['keyword.defend'], ['a', 'b'])).toEqual([
      'keyword.defend a',
      'request',
      'keyword.defend b',
    ]);
  });

  it('lets waiting work run between two rules', async () => {
    expect(
      await orderedRun(['keyword.defend', 'keyword.prune'], ['a']),
    ).toEqual(['keyword.defend a', 'request', 'keyword.prune a']);
  });
});
