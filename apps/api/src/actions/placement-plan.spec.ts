import type { ActionPlacement, MetadataField } from '@asobeast/shared';
import { budgetOf, planPlacements, PlannedKeyword } from './placement-plan';

const placement = (
  field: MetadataField,
  needs: number,
  free: number,
): ActionPlacement => ({
  field,
  words: 'words',
  needs,
  free,
  room: needs <= free,
});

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

  it('takes the free characters of a field the budget does not list from its placement', () => {
    const { left } = planPlacements(
      [planned('kw_a', 80, [placement('keywordField', 7, 100)])],
      new Map(),
    );

    expect(left.get('keywordField')).toBe(93);
  });
});
