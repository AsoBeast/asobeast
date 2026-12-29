import {
  eventFactsOf,
  NO_EVENT_FACTS,
  readsStoredEvidence,
} from './action-event-facts';

describe('eventFactsOf', () => {
  it('reads the competitor of an overtake action', () => {
    expect(
      eventFactsOf({
        rule: 'competitor.investigate_overtake',
        competitorAppId: 'cmp_1',
      }),
    ).toEqual({ ...NO_EVENT_FACTS, competitorAppId: 'cmp_1' });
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

  it('reads the position a keyword held before its fall', () => {
    expect(eventFactsOf({ previousPosition: 4 }).previousPosition).toBe(4);
    expect(
      eventFactsOf({ previousPosition: null }).previousPosition,
    ).toBeNull();
  });

  it('reads the reviews that wait for a reply', () => {
    expect(
      eventFactsOf({ sampleReviewIds: ['r1', 7, 'r2'] }).sampleReviewIds,
    ).toEqual(['r1', 'r2']);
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

describe('readsStoredEvidence', () => {
  it.each([
    ['audit.fix_factor', 'DONE', true],
    ['metadata.fix_lint', 'DONE', true],
    ['listing.ship_update', 'DONE', false],
    ['audit.fix_factor', 'RESOLVED', false],
  ])('reads a %s row that is %s: %s', (rule, status, reads) => {
    expect(readsStoredEvidence({ id: 'a1', rule, status })).toBe(reads);
  });
});
