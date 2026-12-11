import { describe, expect, it } from 'vitest';
import { spikeHeadline } from './funnel-spikes';

const de = { country: 'de', value: 800, usual: 40 };
const fr = { country: 'fr', value: 600, usual: 30 };
const total = { value: 1658, usual: 90 };

describe('spikeHeadline', () => {
  it('names every market when the total jumped with several countries or none', () => {
    expect(spikeHeadline({ total, markets: [] })).toEqual({
      ...total,
      country: null,
    });
    expect(spikeHeadline({ total, markets: [de, fr] })).toEqual({
      ...total,
      country: null,
    });
  });

  it('names the one country that jumped, with or without the total', () => {
    expect(spikeHeadline({ total, markets: [de] })).toEqual(de);
    expect(spikeHeadline({ total: null, markets: [de] })).toEqual(de);
  });

  it('names the largest country when only countries jumped', () => {
    expect(spikeHeadline({ total: null, markets: [de, fr] })).toEqual(de);
  });

  it('names nothing when nothing jumped', () => {
    expect(spikeHeadline({ total: null, markets: [] })).toBeNull();
  });
});
