import type { ActionPlacement, MetadataField } from '@asobeast/shared';
import { budgetOf, planPlacements, PlannedKeyword } from './placement-plan';

let wordCount = 0;

const placement = (
  field: MetadataField,
  needs: number,
  free: number,
): ActionPlacement => ({
  field,
  words: `word${(wordCount += 1)}`,
  needs,
  free,
  room: needs <= free,
});

const worded = (
  field: MetadataField,
  words: string,
  needs: number,
  free: number,
): ActionPlacement => ({ field, words, needs, free, room: needs <= free });

const planned = (
  keywordId: string,
  impact: number,
  placements: ActionPlacement[],
): PlannedKeyword => ({ keywordId, impact, placements });

const rooms = (placements: ActionPlacement[] | undefined) =>
  placements?.map(({ field, room, free }) => [field, room, free]);

describe('budgetOf', () => {
  it('counts the characters each field has free', () => {
    expect(
      budgetOf([
        {
          field: 'subtitle',
          value: 'Plan',
          chars: 4,
          limit: 30,
          indexed: true,
          issues: [],
        },
      ]),
    ).toEqual(new Map([['subtitle', 26]]));
  });
});

describe('planPlacements', () => {
  it('spends a field once', () => {
    const { planned: plan, left } = planPlacements(
      [
        planned('kw_a', 80, [placement('keywordField', 8, 10)]),
        planned('kw_b', 60, [placement('keywordField', 8, 10)]),
      ],
      new Map([['keywordField', 10]]),
    );

    expect(rooms(plan.get('kw_a'))).toEqual([['keywordField', true, 10]]);
    expect(rooms(plan.get('kw_b'))).toEqual([['keywordField', false, 2]]);
    expect(left.get('keywordField')).toBe(2);
  });

  it('moves to the next field with room', () => {
    const { planned: plan } = planPlacements(
      [
        planned('kw_a', 80, [placement('keywordField', 8, 10)]),
        planned('kw_b', 60, [
          placement('keywordField', 8, 10),
          placement('subtitle', 9, 12),
        ]),
      ],
      new Map([
        ['keywordField', 10],
        ['subtitle', 12],
      ]),
    );

    expect(rooms(plan.get('kw_b'))).toEqual([
      ['subtitle', true, 12],
      ['keywordField', false, 2],
    ]);
  });

  it('breaks ties by keyword id', () => {
    const { planned: plan } = planPlacements(
      [
        planned('kw_b', 70, [placement('keywordField', 8, 10)]),
        planned('kw_a', 70, [placement('keywordField', 8, 10)]),
      ],
      new Map([['keywordField', 10]]),
    );

    expect(plan.get('kw_a')?.[0].room).toBe(true);
    expect(plan.get('kw_b')?.[0].room).toBe(false);
  });

  it('never spends a placement without room', () => {
    const { planned: plan, left } = planPlacements(
      [planned('kw_a', 80, [placement('subtitle', 12, 4)])],
      new Map([['subtitle', 4]]),
    );

    expect(rooms(plan.get('kw_a'))).toEqual([['subtitle', false, 4]]);
    expect(left.get('subtitle')).toBe(4);
  });

  it('counts the separator once a field already took an addition', () => {
    const { planned: plan, left } = planPlacements(
      [
        planned('kw_a', 80, [worded('subtitle', 'expense planner', 15, 30)]),
        planned('kw_b', 60, [worded('subtitle', 'savings tracker', 15, 30)]),
      ],
      new Map([['subtitle', 30]]),
    );

    expect(plan.get('kw_b')).toEqual([
      worded('subtitle', 'savings tracker', 16, 15),
    ]);
    expect(left.get('subtitle')).toBe(15);
  });

  it('leaves out of a keyword field addition the words an earlier addition plans', () => {
    const { planned: plan } = planPlacements(
      [
        planned('kw_a', 80, [worded('subtitle', 'budget planner', 14, 30)]),
        planned('kw_b', 60, [
          worded('subtitle', 'budget tracker tools', 20, 30),
          worded('keywordField', 'budget,tracker,tools', 20, 100),
        ]),
      ],
      new Map([
        ['subtitle', 30],
        ['keywordField', 100],
      ]),
    );

    expect(plan.get('kw_b')).toEqual([
      worded('keywordField', 'tracker,tools', 13, 100),
    ]);
  });

  it('drops a placement that repeats a word an earlier addition plans in the field', () => {
    const { planned: plan } = planPlacements(
      [
        planned('kw_a', 80, [worded('title', 'night sky', 10, 25)]),
        planned('kw_b', 60, [
          worded('title', 'night moon', 11, 25),
          worded('shortDescription', 'night moon', 10, 80),
        ]),
      ],
      new Map([
        ['title', 25],
        ['shortDescription', 80],
      ]),
    );

    expect(plan.get('kw_b')).toEqual([
      worded('shortDescription', 'night moon', 10, 80),
    ]);
  });

  it('plans nothing for a keyword whose every placement repeats a planned word', () => {
    const { planned: plan, left } = planPlacements(
      [
        planned('kw_a', 80, [worded('subtitle', 'photo editor', 12, 30)]),
        planned('kw_b', 60, [worded('subtitle', 'photo filter', 12, 30)]),
      ],
      new Map([['subtitle', 30]]),
    );

    expect(plan.get('kw_b')).toEqual([]);
    expect(left.get('subtitle')).toBe(18);
  });

  it('takes the free characters of a field the budget does not list from its placement', () => {
    const { left } = planPlacements(
      [planned('kw_a', 80, [placement('keywordField', 7, 100)])],
      new Map(),
    );

    expect(left.get('keywordField')).toBe(93);
  });
});
