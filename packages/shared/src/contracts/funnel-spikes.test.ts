import { describe, expect, it } from 'vitest';
import { spikeCountry, spikeHeadline } from './funnel-spikes';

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

describe('spikeCountry', () => {
  const spike = { total: null, markets: [de] };

  it('names the one country a jump sentence names', () => {
    expect(spikeCountry({ ...spike, event: 'funnel.browse_spike' })).toBe('de');
    expect(
      spikeCountry({ ...spike, event: 'funnel.install_spike', total }),
    ).toBe('de');
    expect(
      spikeCountry({
        ...spike,
        event: 'funnel.browse_spike',
        markets: [de, fr],
      }),
    ).toBe('de');
  });

  it('names no country for a jump of every market', () => {
    expect(
      spikeCountry({
        ...spike,
        event: 'funnel.browse_spike',
        total,
        markets: [de, fr],
      }),
    ).toBeNull();
  });

  it('names a new country only when it is the only one', () => {
    expect(spikeCountry({ ...spike, event: 'funnel.new_market' })).toBe('de');
    expect(
      spikeCountry({
        ...spike,
        event: 'funnel.new_market',
        markets: [de, fr],
      }),
    ).toBeNull();
    expect(
      spikeCountry({ ...spike, event: 'funnel.new_market', markets: [] }),
    ).toBeNull();
  });
});
