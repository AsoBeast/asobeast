import { eventFactsOf, NO_EVENT_FACTS } from './action-event-facts';

describe('eventFactsOf', () => {
  it('reads the competitor of an overtake action', () => {
    expect(
      eventFactsOf({
        rule: 'competitor.investigate_overtake',
        competitorAppId: 'cmp_1',
      }),
    ).toEqual({ competitorAppId: 'cmp_1' });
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
