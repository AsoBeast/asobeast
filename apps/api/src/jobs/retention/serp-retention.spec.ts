import { serpWindows } from './serp-retention';

describe('serpWindows', () => {
  const now = new Date('2026-07-13T09:30:00.000Z');

  it('cuts each window at UTC midnight minus its days', () => {
    expect(serpWindows(90, 30, now)).toEqual({
      cutoff: new Date('2026-04-14T00:00:00.000Z'),
      deepCutoff: new Date('2026-06-13T00:00:00.000Z'),
    });
  });

  it('answers no cutoff for a window of 0 days', () => {
    expect(serpWindows(0, 0, now)).toEqual({ cutoff: null, deepCutoff: null });
  });
});
