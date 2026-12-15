import { KeywordDays } from '../rankings/top-ten';
import { addDays, toDateKey } from './days';
import {
  DayLists,
  PresenceDay,
  anchoredOn,
  chainBackwards,
  countedLists,
  firstOccurrences,
  heldOn,
  presenceDays,
  stepOf,
} from './peer-presence';

const DAYS = Array.from({ length: 10 }, (_, offset) =>
  toDateKey(addDays(new Date('2026-11-01'), offset)),
);
const WINDOW = DAYS.slice(3);
const BASE = ['own', 'p1', 'p2', 'p3', 'p4', 'p5', 'f1', 'f2', 'f3', 'f4'];
const OTHERS = ['o1', 'o2', 'o3', 'o4', 'o5', 'o6', 'o7', 'o8', 'o9', 'o10'];

type Mutate = (
  keyword: number,
  day: number,
  list: string[],
) => readonly string[] | null;

const keywordId = (keyword: number): string =>
  `k${String(keyword).padStart(2, '0')}`;

const build = (mutate: Mutate, count = 20): Map<string, DayLists> =>
  new Map(
    Array.from({ length: count }, (_, index) => {
      const keyword = index + 1;
      const lists = DAYS.flatMap((day, offset) => {
        const list = mutate(keyword, offset, [...BASE]);
        return list === null ? [] : [[day, list] as const];
      });
      return [keywordId(keyword), new Map(lists)] as const;
    }),
  );

const swap = (list: readonly string[], from: string, to: string): string[] =>
  list.map((app) => (app === from ? to : app));

const levelsOf = (
  keywords: ReadonlyMap<string, DayLists>,
  app: string,
): number[] => {
  const last = WINDOW[WINDOW.length - 1];
  const anchored = anchoredOn(keywords, last);
  const days = presenceDays(anchored, WINDOW);
  const { live, held } = heldOn(anchored, last);
  const anchor = ((held.get(app) ?? 0) / live) * 100;
  return chainBackwards(
    anchor,
    days.map((day) => stepOf(day, [app], live)),
  );
};

const dayOf = (days: PresenceDay[], offset: number): PresenceDay => {
  const day = days.find(({ date }) => date === DAYS[offset]);
  if (day === undefined) throw new Error(`no day ${DAYS[offset]}`);
  return day;
};

const ownFall = build((keyword, day, list) =>
  keyword <= 8 && day >= 7 ? swap(list, 'own', 'n1') : list,
);

describe('firstOccurrences', () => {
  it('keeps the first occurrence of each app in order', () => {
    expect(firstOccurrences(['a', 'b', 'a', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('cuts the list to the top 10', () => {
    const twelve = Array.from({ length: 12 }, (_, index) => `app${index}`);
    expect(firstOccurrences(twelve)).toEqual(twelve.slice(0, 10));
  });
});

describe('countedLists', () => {
  const capturedAt = new Date('2026-11-06T03:00:00.000Z');
  const listed: KeywordDays = new Map([
    [DAYS[5], { apps: ['a', 'b', 'a'], capturedAt }],
  ]);

  it('answers the list of a day the app checked', () => {
    const counted = countedLists([{ day: DAYS[5], empty: false }], listed);
    expect(counted.get(DAYS[5])).toEqual(['a', 'b']);
  });

  it('answers an empty list for a confirmed empty check', () => {
    const counted = countedLists([{ day: DAYS[5], empty: true }], undefined);
    expect(counted.get(DAYS[5])).toEqual([]);
  });

  it('keeps a confirmed empty check over a list captured later that day', () => {
    const counted = countedLists([{ day: DAYS[5], empty: true }], listed);
    expect(counted.get(DAYS[5])).toEqual([]);
  });

  it('answers nothing for a check without a list', () => {
    const counted = countedLists([{ day: DAYS[5], empty: false }], undefined);
    expect(counted.has(DAYS[5])).toBe(false);
  });

  it('never answers a list the app did not check', () => {
    const counted = countedLists([{ day: DAYS[6], empty: false }], listed);
    expect(counted.has(DAYS[5])).toBe(false);
    expect(counted.size).toBe(0);
  });
});

describe('presenceDays', () => {
  it('counts an own fall as losses of the app and gains of its replacement', () => {
    const days = presenceDays(ownFall, WINDOW);
    const fall = dayOf(days, 7);
    expect(fall.live).toBe(20);
    expect(fall.moves.get('own')).toEqual({ gained: 0, lost: 8 });
    expect(fall.moves.get('n1')).toEqual({ gained: 8, lost: 0 });
    expect(levelsOf(ownFall, 'own')).toEqual([100, 100, 100, 100, 60, 60, 60]);
  });

  it('carries a missed run to the next day that checked the keyword', () => {
    const keywords = build((keyword, day, list) => {
      if (day === 6) return null;
      return keyword <= 4 && day >= 7 ? swap(list, 'own', 'n1') : list;
    });
    const days = presenceDays(keywords, WINDOW);
    expect(days.map(({ live }) => live)).toEqual([20, 20, 20, 20, 20, 20, 20]);
    expect(dayOf(days, 6).moves.size).toBe(0);
    expect(dayOf(days, 6).checked).toBe(0);
    expect(dayOf(days, 7).checked).toBe(20);
    expect(dayOf(days, 7).moves.get('own')).toEqual({ gained: 0, lost: 4 });
    expect(levelsOf(keywords, 'own')).toEqual([100, 100, 100, 100, 80, 80, 80]);
  });

  it('never moves the line when keywords start being tracked', () => {
    const keywords = build((keyword, day, list) => {
      if (keyword <= 20) return list;
      return day >= 6 ? OTHERS : null;
    }, 30);
    const days = presenceDays(keywords, WINDOW);
    expect(dayOf(days, 6).moves.size).toBe(0);
    const { live, held } = heldOn(keywords, DAYS[9]);
    expect(live).toBe(30);
    expect(held.get('own')).toBe(20);
    const levels = levelsOf(keywords, 'own');
    expect(levels).toHaveLength(7);
    levels.forEach((level) => expect(level).toBeCloseTo(66.67, 2));
  });

  it('counts a confirmed empty list as a loss for every app', () => {
    const keywords = build((keyword, day, list) =>
      keyword === 1 && day >= 8 ? [] : list,
    );
    const emptied = dayOf(presenceDays(keywords, WINDOW), 8);
    expect(emptied.live).toBe(20);
    expect(emptied.moves.get('own')).toEqual({ gained: 0, lost: 1 });
    expect(emptied.moves.get('p1')).toEqual({ gained: 0, lost: 1 });
    expect(levelsOf(keywords, 'own')).toEqual([
      100, 100, 100, 100, 100, 95, 95,
    ]);
    expect(levelsOf(keywords, 'p1')).toEqual([100, 100, 100, 100, 100, 95, 95]);
  });

  it('lets a keyword back after more than three days re-enter without a step', () => {
    const keywords = build((keyword, day, list) => {
      if (keyword !== 1) return list;
      if (day <= 3) return list;
      return day === 9 ? swap(list, 'own', 'n1') : null;
    });
    const days = presenceDays(keywords, WINDOW);
    expect(dayOf(days, 7).live).toBe(19);
    expect(dayOf(days, 8).live).toBe(19);
    expect(dayOf(days, 9).live).toBe(20);
    expect(dayOf(days, 9).moves.size).toBe(0);
    const { live, held } = heldOn(keywords, DAYS[9]);
    expect(held.get('own')).toBe(19);
    expect(live).toBe(20);
    expect(levelsOf(keywords, 'own')).toEqual([95, 95, 95, 95, 95, 95, 95]);
  });

  it('counts a list three days back as the previous one and four days back as none', () => {
    const keywords = build((keyword, day, list) => {
      if (day === 3) return list;
      const fell = swap(list, 'own', 'n1');
      if (keyword === 1) return day === 6 ? fell : null;
      return day === 7 ? fell : null;
    }, 2);
    const days = presenceDays(keywords, WINDOW);
    expect(dayOf(days, 6).moves.get('own')).toEqual({ gained: 0, lost: 1 });
    expect(dayOf(days, 7).moves.size).toBe(0);
    expect(dayOf(days, 7).live).toBe(2);
  });
});

describe('anchoredOn', () => {
  const lists = (days: readonly number[]): DayLists =>
    new Map(days.map((offset) => [DAYS[offset], BASE] as const));

  it('keeps the unbroken run of lists that reaches the day', () => {
    const anchored = anchoredOn(
      new Map([['k01', lists([0, 1, 2, 5, 7, 9])]]),
      DAYS[9],
    );
    expect([...(anchored.get('k01')?.keys() ?? [])]).toEqual([
      DAYS[9],
      DAYS[7],
      DAYS[5],
      DAYS[2],
      DAYS[1],
      DAYS[0],
    ]);
  });

  it('starts the run after a gap of more than three days', () => {
    const anchored = anchoredOn(
      new Map([['k01', lists([0, 1, 2, 6, 9])]]),
      DAYS[9],
    );
    expect([...(anchored.get('k01')?.keys() ?? [])]).toEqual([
      DAYS[9],
      DAYS[6],
    ]);
  });

  it('leaves out a keyword without a list within three days of the day', () => {
    const anchored = anchoredOn(
      new Map([
        ['k01', lists([5])],
        ['k02', lists([6, 9])],
      ]),
      DAYS[9],
    );
    expect([...anchored.keys()]).toEqual(['k02']);
  });

  it('leaves out the lists after the day', () => {
    const anchored = anchoredOn(new Map([['k01', lists([7, 8])]]), DAYS[7]);
    expect([...(anchored.get('k01')?.keys() ?? [])]).toEqual([DAYS[7]]);
  });
});

describe('stepOf', () => {
  const moves = new Map([['own', { gained: 1, lost: 3 }]]);

  it('is 0 when no keyword is live', () => {
    expect(
      stepOf({ date: DAYS[5], live: 0, checked: 0, moves }, ['own'], 0),
    ).toBe(0);
  });

  it('is 0 for no apps', () => {
    expect(
      stepOf({ date: DAYS[5], live: 20, checked: 20, moves }, [], 20),
    ).toBe(0);
  });

  it("divides by the line's live keywords, not the day's", () => {
    expect(
      stepOf({ date: DAYS[5], live: 10, checked: 10, moves }, ['own'], 20),
    ).toBe(-10);
  });

  it('averages the moves of several apps over the live keywords', () => {
    const pooled = new Map([
      ['a', { gained: 0, lost: 4 }],
      ['b', { gained: 2, lost: 0 }],
    ]);
    expect(
      stepOf(
        { date: DAYS[5], live: 20, checked: 20, moves: pooled },
        ['a', 'b'],
        20,
      ),
    ).toBe(-5);
  });
});

describe('chainBackwards', () => {
  it('ends at the anchor and ignores the first step', () => {
    expect(chainBackwards(60, [5, 0, -40, 0])).toEqual([100, 100, 60, 60]);
  });

  it('answers no levels for no steps', () => {
    expect(chainBackwards(60, [])).toEqual([]);
  });
});
