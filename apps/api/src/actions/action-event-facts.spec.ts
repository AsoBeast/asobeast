import { eventFactsOf, NO_EVENT_FACTS } from './action-event-facts';

describe('eventFactsOf', () => {
  it('reads the competitor of an overtake action', () => {
    expect(
      eventFactsOf({
        rule: 'competitor.investigate_overtake',
        competitorAppId: 'cmp_1',
      }),
    ).toEqual({ competitorAppId: 'cmp_1', changedAt: null, version: null });
  });

  it('reads the change day of a drop', () => {
    expect(
      eventFactsOf({ rule: 'rank.investigate_drop', changedAt: '2026-07-10' })
        .changedAt,
    ).toBe('2026-07-10');
  });

  it.each([
    ['a worded day', '10 July'],
    ['a number', 20260710],
  ])('reads no change day from %s', (_name, changedAt) => {
    expect(eventFactsOf({ changedAt }).changedAt).toBeNull();
  });

  it('reads the version of a theme', () => {
    expect(
      eventFactsOf({ rule: 'reviews.investigate_theme', version: '3.1' })
        .version,
    ).toBe('3.1');
  });

  it.each([
    ['an empty record', {}],
    ['null', null],
    ['a string', 'cmp_1'],
    ['an empty competitor', { competitorAppId: '' }],
    ['a number', { competitorAppId: 7 }],
  ])('reads no facts from %s', (_name, evidence) => {
    expect(eventFactsOf(evidence)).toEqual(NO_EVENT_FACTS);
  });
});
