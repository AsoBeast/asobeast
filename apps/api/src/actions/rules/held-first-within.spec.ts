import type { KeywordPruneEvidence } from '@asobeast/shared';
import { actionFingerprint } from '../action-fingerprint';
import type { DetectedAction } from '../action-rule';
import { heldFirstWithin } from './held-first-within';

const detection = (keywordId: string): DetectedAction => ({
  rule: 'keyword.prune',
  appId: 'app_1',
  store: 'APP_STORE',
  country: 'us',
  keywordId,
  discriminator: null,
  terms: { reach: 0.5, severity: 0.5, confidence: 1 },
  evidence: {} as KeywordPruneEvidence,
});

const idsOf = (detections: readonly DetectedAction[]) =>
  detections.map(({ keywordId, withheld }) => ({ keywordId, withheld }));

describe('heldFirstWithin', () => {
  const ranked = ['a', 'b', 'c', 'd'].map(detection);

  it('keeps the strongest within the cap when nothing is held', () => {
    expect(idsOf(heldFirstWithin(ranked, new Set(), 2))).toEqual([
      { keywordId: 'a', withheld: undefined },
      { keywordId: 'b', withheld: undefined },
      { keywordId: 'c', withheld: true },
      { keywordId: 'd', withheld: true },
    ]);
  });

  it('keeps a held detection in its slot ahead of stronger ones', () => {
    const held = new Set([actionFingerprint(ranked[3])]);

    expect(idsOf(heldFirstWithin(ranked, held, 2))).toEqual([
      { keywordId: 'd', withheld: undefined },
      { keywordId: 'a', withheld: undefined },
      { keywordId: 'b', withheld: true },
      { keywordId: 'c', withheld: true },
    ]);
  });

  it('withholds held detections past the cap in their own order', () => {
    const held = new Set(ranked.map(actionFingerprint));

    expect(idsOf(heldFirstWithin(ranked, held, 3)).at(-1)).toEqual({
      keywordId: 'd',
      withheld: true,
    });
  });
});
