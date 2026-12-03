import type { FunnelSpikePayload } from '@asobeast/shared';
import { funnelSpike, newMarkets } from '../listing-events.fixture';
import { Translator } from '../../i18n/translator';
import {
  funnelSpikeDetail,
  funnelSpikeFacts,
  funnelSpikeSentence,
} from './report-funnel-spike';

const translate = new Translator().bind('en', 'alerts');

const sentence = (alert: FunnelSpikePayload, withFlag = false) =>
  funnelSpikeSentence(alert, withFlag, translate);

const onPlay = { id: 'a', name: 'My App', store: 'GOOGLE_PLAY' } as const;

describe('funnelSpikeSentence', () => {
  it('compares browse impressions with their usual level', () => {
    expect(sentence(funnelSpike())).toBe(
      'Browse impressions of My App were 6 times their usual level on 30 Oct 2026',
    );
  });

  it('says where the numbers come from almost none', () => {
    expect(sentence(funnelSpike({ total: { value: 1658, usual: 0.5 } }))).toBe(
      'Browse impressions of My App jumped to 1,658 on 30 Oct 2026, from almost none',
    );
  });

  it('names the country when only one spiked', () => {
    const us = funnelSpike({
      markets: [{ country: 'us', value: 1200, usual: 200 }],
    });

    expect(sentence(us)).toBe(
      'Browse impressions of My App were 6 times their usual level in US on 30 Oct 2026',
    );
    expect(sentence(us, true)).toContain('in 🇺🇸 US on');
    expect(
      sentence({ ...us, markets: [{ country: 'us', value: 900, usual: 0 }] }),
    ).toBe(
      'Browse impressions of My App jumped to 900 in US on 30 Oct 2026, from almost none',
    );
  });

  it('names the largest country when the total did not spike', () => {
    expect(sentence(funnelSpike({ total: null }))).toBe(
      'Browse impressions of My App were 7 times their usual level in US on 30 Oct 2026',
    );
  });

  it('names Get taps for an install spike', () => {
    expect(
      sentence(
        funnelSpike({
          event: 'funnel.install_spike',
          total: { value: 60, usual: 20 },
        }),
      ),
    ).toBe('Get taps of My App were 3 times their usual level on 30 Oct 2026');
  });

  it('names the new countries and their impressions', () => {
    expect(sentence(newMarkets())).toBe(
      'My App was seen in BR for the first time in 90 days on 30 Oct 2026: 24 impressions',
    );
    expect(
      sentence(
        newMarkets({
          markets: [
            { country: 'br', value: 1024, usual: 0 },
            { country: 'mx', value: 20, usual: 0 },
          ],
        }),
      ),
    ).toBe(
      'My App was seen in BR and MX for the first time in 90 days on 30 Oct 2026: 1,044 impressions',
    );
  });

  it('uses the words of Google Play', () => {
    expect(sentence(funnelSpike({ app: onPlay }))).toMatch(
      /^Browse visitors of/,
    );
    expect(
      sentence(funnelSpike({ app: onPlay, event: 'funnel.install_spike' })),
    ).toMatch(/^Acquisitions of/);
    expect(sentence(newMarkets({ app: onPlay }))).toMatch(/24 visitors$/);
  });
});

describe('funnelSpikeDetail', () => {
  it('lists the countries with their usual level', () => {
    expect(funnelSpikeDetail(funnelSpike())).toBe(
      'US 1,400, usually 200 · DE 240',
    );
  });

  it('adds the story the store lists', () => {
    expect(
      funnelSpikeDetail(
        funnelSpike({ evidence: { kind: 'story', title: 'Focus apps' } }),
      ),
    ).toBe(
      'US 1,400, usually 200 · DE 240 · The store lists a new story, "Focus apps"',
    );
    expect(
      funnelSpikeDetail(
        funnelSpike({ markets: [], evidence: { kind: 'story', title: null } }),
      ),
    ).toBe('The store lists a new story');
  });

  it('words a nomination as one', () => {
    expect(
      funnelSpikeDetail(
        funnelSpike({ markets: [], evidence: { kind: 'nomination' } }),
      ),
    ).toBe('A featuring nomination you submitted covers this day');
  });

  it('is empty when only the total spiked', () => {
    expect(funnelSpikeDetail(funnelSpike({ markets: [] }))).toBeNull();
  });
});

describe('funnelSpikeFacts', () => {
  it('lists the day, the total, the countries and the evidence', () => {
    expect(
      funnelSpikeFacts(funnelSpike({ evidence: { kind: 'nomination' } })),
    ).toEqual([
      { label: 'Day', value: '30 Oct 2026' },
      { label: 'All markets', value: '1,658, usually 270' },
      { label: 'Countries', value: 'US 1,400, usually 200 · DE 240' },
      {
        label: 'Evidence',
        value: 'A featuring nomination you submitted covers this day',
      },
    ]);
  });

  it('leaves out what the alert does not hold', () => {
    expect(funnelSpikeFacts(newMarkets()).map((fact) => fact.label)).toEqual([
      'Day',
      'Countries',
    ]);
    expect(
      funnelSpikeFacts(funnelSpike({ markets: [] })).map((fact) => fact.label),
    ).toEqual(['Day', 'All markets']);
  });
});
