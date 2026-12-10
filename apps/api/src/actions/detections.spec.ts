import { ActionRule } from '@asobeast/shared';
import { DetectedAction } from './action-rule';
import { dedupeByFingerprint, scoreDetection } from './detections';
import { detectedAction } from './rules/rule-context.fixture';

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
