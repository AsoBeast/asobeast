import { funnelPeriod } from './funnel-period';

const TODAY = new Date('2026-10-16T00:00:00.000Z');

const keys = ({ from, to, days }: ReturnType<typeof funnelPeriod>) => [
  from.toISOString().slice(0, 10),
  to.toISOString().slice(0, 10),
  days,
];

describe('funnelPeriod', () => {
  it.each([
    ['the last 90 days by default', {}, ['2026-07-19', '2026-10-16', 90]],
    ['the last days asked for', { days: 7 }, ['2026-10-10', '2026-10-16', 7]],
    [
      '90 days ending on to',
      { to: '2026-04-30' },
      ['2026-01-31', '2026-04-30', 90],
    ],
    [
      'the days ending on to',
      { days: 7, to: '2026-04-30' },
      ['2026-04-24', '2026-04-30', 7],
    ],
    [
      'from up to today',
      { from: '2026-10-01' },
      ['2026-10-01', '2026-10-16', 16],
    ],
    [
      'both days included',
      { from: '2026-03-01', to: '2026-03-31' },
      ['2026-03-01', '2026-03-31', 31],
    ],
    [
      'a single day',
      { from: '2026-10-16', to: '2026-10-16' },
      ['2026-10-16', '2026-10-16', 1],
    ],
    [
      'exactly 365 days',
      { from: '2025-10-17', to: '2026-10-16' },
      ['2025-10-17', '2026-10-16', 365],
    ],
  ])('reads %s', (_, query, expected) => {
    expect(keys(funnelPeriod(query, TODAY))).toEqual(expected);
  });

  it.each([
    ['a to after today', { to: '2026-10-17' }, 'to must not be after today'],
    [
      'a from after to',
      { from: '2026-10-02', to: '2026-10-01' },
      'from must not be after to',
    ],
    ['a from after today', { from: '2026-10-17' }, 'from must not be after to'],
    [
      'from with days',
      { from: '2026-10-01', days: 7 },
      'days cannot be combined with from',
    ],
    [
      'more than 365 days',
      { from: '2025-10-16', to: '2026-10-16' },
      'Range must not exceed 365 days',
    ],
  ])('refuses %s', (_, query, message) => {
    expect(() => funnelPeriod(query, TODAY)).toThrow(message);
  });
});
