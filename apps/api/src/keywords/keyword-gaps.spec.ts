import { uncheckedApps } from './keyword-gaps';
import type { LatestChecks } from './latest-checks';

describe('uncheckedApps', () => {
  const latest: LatestChecks = new Map([
    ['you', new Map([['kw', { day: '2026-11-03', position: null }]])],
    ['rival', new Map([['kw', { day: '2026-11-03', position: 4 }]])],
  ]);

  it('keeps an app checked and not found out of the list', () => {
    expect(uncheckedApps(latest, ['you', 'rival'], 'kw')).toEqual([]);
  });

  it('lists an app with no check, in the order given', () => {
    expect(
      uncheckedApps(latest, ['you', 'fresh', 'rival', 'newer'], 'kw'),
    ).toEqual(['fresh', 'newer']);
  });

  it('lists every app for a keyword nobody has checked', () => {
    expect(uncheckedApps(latest, ['you', 'rival'], 'other')).toEqual([
      'you',
      'rival',
    ]);
  });
});
