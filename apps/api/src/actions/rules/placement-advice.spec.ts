import type { ActionEvidence } from '@asobeast/shared';
import { explainsWait, waitKeyOf } from './placement-advice';

describe('waitKeyOf', () => {
  const blocked = { blockedBy: ['policy-term'] };

  it('answers nothing for evidence that does not wait', () => {
    expect(waitKeyOf({ rule: 'keyword.add_uncovered' })).toBeNull();
    expect(waitKeyOf(null)).toBeNull();
    expect(waitKeyOf('x')).toBeNull();
  });

  it('keys a wait by its reasons alone', () => {
    expect(waitKeyOf(blocked)).toBe(
      waitKeyOf({ blockedBy: ['policy-term'], opportunity: 3 }),
    );
    expect(waitKeyOf(blocked)).not.toBe(
      waitKeyOf({ blockedBy: ['repeats-title-word'] }),
    );
    expect(waitKeyOf(blocked)).not.toBe(
      waitKeyOf({ heldBy: 'serp.hold_volatile' }),
    );
  });

  it('says an evidence explains a wait exactly when it has a key', () => {
    const waiting = [
      blocked,
      { blockedBy: ['repeats-title-word'] },
      { heldBy: 'serp.hold_volatile' },
    ];

    for (const evidence of waiting) {
      expect(explainsWait(evidence as unknown as ActionEvidence)).toBe(true);
    }
    expect(
      explainsWait({
        rule: 'keyword.add_uncovered',
      } as unknown as ActionEvidence),
    ).toBe(false);
  });
});
