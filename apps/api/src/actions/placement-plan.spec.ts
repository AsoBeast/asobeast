import type { ActionPlacement, MetadataField } from '@asobeast/shared';
import {
  budgetOf,
  MarketPlan,
  planPlacements,
  PlannedKeyword,
} from './placement-plan';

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

const start = (entries: [MetadataField, number][] = []): MarketPlan => ({
  chars: new Map(entries),
  words: new Map(),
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

  it('counts no free characters for a field over its limit', () => {
    expect(
      budgetOf([
        {
          field: 'subtitle',
          value: 'Retouch and share your art every single day',
          chars: 43,
          limit: 30,
          indexed: true,
          issues: [],
        },
      ]),
    ).toEqual(new Map([['subtitle', 0]]));
  });
});

describe('planPlacements', () => {
  it('reports a field over its limit as having no free characters', () => {
    const { planned: plan } = planPlacements(
      [planned('kw_a', 80, [placement('subtitle', 10, 0)])],
      {
        chars: budgetOf([
          {
            field: 'subtitle',
            value: 'Retouch and share your art every single day',
            chars: 43,
            limit: 30,
            indexed: true,
            issues: [],
          },
        ]),
        words: new Map(),
      },
    );

    expect(rooms(plan.get('kw_a'))).toEqual([['subtitle', false, 0]]);
  });

  it('spends a field once', () => {
    const { planned: plan, left } = planPlacements(
      [
        planned('kw_a', 80, [placement('keywordField', 8, 10)]),
        planned('kw_b', 60, [placement('keywordField', 8, 10)]),
      ],
      start([['keywordField', 10]]),
    );

    expect(rooms(plan.get('kw_a'))).toEqual([['keywordField', true, 10]]);
    expect(rooms(plan.get('kw_b'))).toEqual([['keywordField', false, 2]]);
    expect(left.chars.get('keywordField')).toBe(2);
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
      start([
        ['keywordField', 10],
        ['subtitle', 12],
      ]),
    );

    expect(rooms(plan.get('kw_b'))).toEqual([['subtitle', true, 12]]);
  });

  it('reports a placement without room against what the plan left in its field', () => {
    const { planned: plan } = planPlacements(
      [
        planned('kw_a', 80, [placement('keywordField', 8, 10)]),
        planned('kw_b', 60, [placement('keywordField', 12, 10)]),
      ],
      start([['keywordField', 10]]),
    );

    expect(rooms(plan.get('kw_b'))).toEqual([['keywordField', false, 2]]);
  });

  it('counts the separator a placement without room needs after an earlier addition', () => {
    const { planned: plan } = planPlacements(
      [
        planned('kw_a', 80, [worded('subtitle', 'photo editor', 12, 30)]),
        planned('kw_b', 60, [
          worded('subtitle', 'drawing tools for every artists', 31, 30),
        ]),
      ],
      start([['subtitle', 30]]),
    );

    expect(plan.get('kw_b')).toEqual([
      worded('subtitle', 'drawing tools for every artists', 32, 18),
    ]);
  });

  it('breaks ties by keyword id', () => {
    const { planned: plan } = planPlacements(
      [
        planned('kw_b', 70, [placement('keywordField', 8, 10)]),
        planned('kw_a', 70, [placement('keywordField', 8, 10)]),
      ],
      start([['keywordField', 10]]),
    );

    expect(plan.get('kw_a')?.[0].room).toBe(true);
    expect(plan.get('kw_b')?.[0].room).toBe(false);
  });

  it('never spends a placement without room', () => {
    const { planned: plan, left } = planPlacements(
      [planned('kw_a', 80, [placement('subtitle', 12, 4)])],
      start([['subtitle', 4]]),
    );

    expect(rooms(plan.get('kw_a'))).toEqual([['subtitle', false, 4]]);
    expect(left.chars.get('subtitle')).toBe(4);
  });

  it('offers only the field it reserved when one fits', () => {
    const { planned: plan } = planPlacements(
      [
        planned('kw_a', 80, [
          worded('title', 'photo editor', 13, 19),
          worded('shortDescription', 'photo editor', 13, 20),
        ]),
        planned('kw_b', 60, [
          worded('shortDescription', 'drawing tools', 14, 20),
        ]),
      ],
      start([
        ['title', 19],
        ['shortDescription', 20],
      ]),
    );

    expect(plan.get('kw_a')).toEqual([worded('title', 'photo editor', 13, 19)]);
    expect(plan.get('kw_b')).toEqual([
      worded('shortDescription', 'drawing tools', 14, 20),
    ]);
  });

  it('reserves a trimmed keyword field addition that fits once trimmed', () => {
    const { planned: plan } = planPlacements(
      [
        planned('kw_a', 80, [worded('subtitle', 'budget planner', 14, 30)]),
        planned('kw_b', 60, [
          {
            ...worded('keywordField', 'budget,tracker', 15, 8),
            room: false,
          },
        ]),
      ],
      start([
        ['subtitle', 30],
        ['keywordField', 8],
      ]),
    );

    expect(plan.get('kw_b')).toEqual([worded('keywordField', 'tracker', 8, 8)]);
  });

  it('carries the words an earlier plan added', () => {
    const { planned: plan } = planPlacements(
      [planned('kw_a', 80, [worded('title', 'pet care', 9, 26)])],
      {
        chars: new Map([['title', 17]]),
        words: new Map([['title', new Set(['pet'])]]),
      },
    );

    expect(plan.get('kw_a')).toEqual([]);
  });

  it('counts the separator once a field already took an addition', () => {
    const { planned: plan, left } = planPlacements(
      [
        planned('kw_a', 80, [worded('subtitle', 'expense planner', 15, 30)]),
        planned('kw_b', 60, [worded('subtitle', 'savings tracker', 15, 30)]),
      ],
      start([['subtitle', 30]]),
    );

    expect(plan.get('kw_b')).toEqual([
      worded('subtitle', 'savings tracker', 16, 15),
    ]);
    expect(left.chars.get('subtitle')).toBe(15);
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
      start([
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
      start([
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
      start([['subtitle', 30]]),
    );

    expect(plan.get('kw_b')).toEqual([]);
    expect(left.chars.get('subtitle')).toBe(18);
  });

  it('plans a store word once for two keywords of one field', () => {
    const { planned: plan } = planPlacements(
      [
        planned('kw_a', 80, [worded('subtitle', 'best photo', 10, 30)]),
        planned('kw_b', 60, [worded('subtitle', 'best video', 10, 30)]),
      ],
      start([['subtitle', 30]]),
    );

    expect(plan.get('kw_a')).toEqual([
      worded('subtitle', 'best photo', 10, 30),
    ]);
    expect(plan.get('kw_b')).toEqual([]);
  });

  it('leaves a planned store word out of a keyword field addition', () => {
    const { planned: plan } = planPlacements(
      [
        planned('kw_a', 80, [worded('keywordField', 'best,photo', 10, 100)]),
        planned('kw_b', 60, [worded('keywordField', 'best,video', 10, 100)]),
      ],
      start([['keywordField', 100]]),
    );

    expect(plan.get('kw_b')).toEqual([worded('keywordField', 'video', 6, 90)]);
  });

  it('treats a plural of a planned word as planned', () => {
    const { planned: plan } = planPlacements(
      [
        planned('kw_a', 80, [worded('keywordField', 'photo,editors', 13, 100)]),
        planned('kw_b', 60, [worded('keywordField', 'photo,editor', 12, 100)]),
      ],
      start([['keywordField', 100]]),
    );

    expect(plan.get('kw_b')).toEqual([]);
  });

  it('treats a spaceless word inside a planned word as planned', () => {
    const { planned: plan } = planPlacements(
      [
        planned('kw_a', 80, [worded('keywordField', '写真加工', 4, 100)]),
        planned('kw_b', 60, [worded('keywordField', '写真', 2, 100)]),
      ],
      start([['keywordField', 100]]),
    );

    expect(plan.get('kw_b')).toEqual([]);
  });

  it('does not block the longer word after the shorter one', () => {
    const { planned: plan } = planPlacements(
      [
        planned('kw_a', 80, [worded('keywordField', '写真', 2, 100)]),
        planned('kw_b', 60, [worded('keywordField', '写真加工', 4, 100)]),
      ],
      start([['keywordField', 100]]),
    );

    expect(plan.get('kw_b')).toEqual([
      worded('keywordField', '写真加工', 5, 98),
    ]);
  });

  it('takes the free characters of a field the budget does not list from its placement', () => {
    const { left } = planPlacements(
      [planned('kw_a', 80, [placement('keywordField', 7, 100)])],
      start(),
    );

    expect(left.chars.get('keywordField')).toBe(93);
  });
});
