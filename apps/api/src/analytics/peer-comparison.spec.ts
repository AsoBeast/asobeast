import { addDays, toDateKey } from './days';
import { comparePeers, PeerComparisonInput } from './peer-comparison';
import { DayLists } from './peer-presence';
import { PeerCandidate } from './peer-selection';

const DAYS = Array.from({ length: 10 }, (_, offset) =>
  toDateKey(addDays(new Date('2026-11-01'), offset)),
);
const WINDOW = DAYS.slice(3);
const BASE = ['own', 'p1', 'p2', 'p3', 'p4', 'p5', 'f1', 'f2', 'f3', 'f4'];
const PEERS = ['p1', 'p2', 'p3', 'p4', 'p5'];

type Mutate = (
  keyword: number,
  day: number,
  list: string[],
) => readonly string[] | null;

const build = (mutate: Mutate, count = 20): Map<string, DayLists> =>
  new Map(
    Array.from({ length: count }, (_, index) => {
      const keyword = index + 1;
      const lists = DAYS.flatMap((day, offset) => {
        const list = mutate(keyword, offset, [...BASE]);
        return list === null ? [] : [[day, list] as const];
      });
      return [`k${keyword}`, new Map(lists)] as const;
    }),
  );

const swap = (list: readonly string[], from: string, to: string): string[] =>
  list.map((app) => (app === from ? to : app));

const candidate = (storeAppId: string): PeerCandidate => ({
  storeAppId,
  presence: 140,
  overlap: 20,
  eligible: true,
});

const input = (
  keywords: Map<string, DayLists>,
  overrides: Partial<PeerComparisonInput> = {},
): PeerComparisonInput => ({
  ownStoreAppId: 'own',
  tracked: keywords.size,
  keywords,
  days: WINDOW,
  peers: PEERS.map(candidate),
  sameDeveloper: new Set(),
  ...overrides,
});

const fallOf =
  (apps: readonly string[], keywords = 8, day = 7): Mutate =>
  (keyword, offset, list) =>
    keyword <= keywords && offset >= day
      ? apps.reduce((moved, app) => swap(moved, app, `n-${app}`), list)
      : list;

describe('comparePeers', () => {
  it("reads the reporter's case as the app's own fall", () => {
    const figures = comparePeers(input(build(fallOf(['own']))));
    expect(figures.status).toBe('ready');
    expect(figures.live).toBe(20);
    expect(figures.own).toEqual({ share: 60, change: -40 });
    expect(figures.pool).toEqual({ peers: 5, share: 100, change: 0 });
    expect(figures.fellLikeYou).toBe(0);
    expect(figures.days.find(({ date }) => date === DAYS[7])).toEqual({
      date: DAYS[7],
      live: 20,
      own: 60,
      peers: 100,
      gained: 0,
      lost: 8,
    });
    expect(figures.days[0]).toEqual({
      date: DAYS[3],
      live: 20,
      own: 100,
      peers: 100,
      gained: 0,
      lost: 0,
    });
  });

  it('reads a fall shared with the peers as the market moving', () => {
    const figures = comparePeers(
      input(build(fallOf(['own', 'p1', 'p2', 'p3']))),
    );
    expect(figures.own.change).toBe(-40);
    expect(
      figures.peers.map(({ storeAppId, change }) => [storeAppId, change]),
    ).toEqual([
      ['p1', -40],
      ['p2', -40],
      ['p3', -40],
      ['p4', 0],
      ['p5', 0],
    ]);
    expect(figures.pool).toEqual({ peers: 5, share: 76, change: -24 });
    expect(figures.fellLikeYou).toBe(3);
  });

  it('counts a peer that fell exactly half as far as falling like the app', () => {
    const keywords = build((keyword, day, list) => {
      const own = fallOf(['own'])(keyword, day, list);
      return own !== null && keyword <= 4 && day >= 7
        ? swap(own, 'p1', 'n-p1')
        : own;
    });
    const figures = comparePeers(input(keywords));
    expect(figures.peers[0].change).toBe(-20);
    expect(figures.fellLikeYou).toBe(1);
  });

  it('answers no fellLikeYou when the app rose', () => {
    const keywords = build((keyword, day, list) =>
      keyword <= 8 && day < 7 ? swap(list, 'own', 'f5') : list,
    );
    const figures = comparePeers(input(keywords));
    expect(figures.own).toEqual({ share: 100, change: 40 });
    expect(figures.fellLikeYou).toBeNull();
  });

  it('answers no fellLikeYou for a fall under a point', () => {
    const figures = comparePeers(input(build(fallOf(['own'], 1), 200)));
    expect(figures.own.change).toBe(-0.5);
    expect(figures.fellLikeYou).toBeNull();
  });

  it('counts the peers for a fall of exactly one point', () => {
    const figures = comparePeers(input(build(fallOf(['own'], 1), 100)));
    expect(figures.own.change).toBe(-1);
    expect(figures.fellLikeYou).toBe(0);
  });

  it('judges the fall by the change it answers', () => {
    const figures = comparePeers(input(build(fallOf(['own'], 1), 104)));
    expect(figures.own.change).toBe(-1);
    expect(figures.fellLikeYou).toBe(0);
  });

  it('rounds the levels only once the line is chained', () => {
    const keywords = build(
      (keyword, day, list) =>
        keyword <= 3 && day >= 6 + keyword ? swap(list, 'own', 'n1') : list,
      30,
    );
    const figures = comparePeers(input(keywords));
    expect(figures.days.map(({ own }) => own)).toEqual([
      100, 100, 100, 100, 96.7, 93.3, 90,
    ]);
    expect(figures.own).toEqual({ share: 90, change: -10 });
  });

  it('lists an app of the same developer and leaves it out of the pool', () => {
    const figures = comparePeers(
      input(build(fallOf(['own', 'p1'])), { sameDeveloper: new Set(['p1']) }),
    );
    expect(figures.peers[0]).toEqual({
      storeAppId: 'p1',
      sameDeveloper: true,
      pooled: false,
      overlap: 20,
      share: 60,
      change: -40,
    });
    expect(figures.pool).toEqual({ peers: 4, share: 100, change: 0 });
  });

  it('leaves out an app under the overlap floor from the pool', () => {
    const figures = comparePeers(
      input(build(fallOf(['own'])), {
        peers: [
          ...PEERS.map(candidate),
          { ...candidate('c1'), eligible: false },
        ],
      }),
    );
    expect(figures.peers.at(-1)).toMatchObject({
      storeAppId: 'c1',
      pooled: false,
      share: 0,
      change: 0,
    });
    expect(figures.pool?.peers).toBe(5);
  });

  it('draws a pool of exactly three peers', () => {
    const figures = comparePeers(
      input(build(fallOf(['own'])), {
        peers: PEERS.slice(0, 3).map(candidate),
      }),
    );
    expect(figures.pool).toEqual({ peers: 3, share: 100, change: 0 });
  });

  it('draws no peer line under three pooled peers', () => {
    const figures = comparePeers(
      input(build(fallOf(['own'])), {
        peers: PEERS.slice(0, 2).map(candidate),
      }),
    );
    expect(figures.pool).toBeNull();
    expect(figures.fellLikeYou).toBeNull();
    expect(figures.days.every(({ peers }) => peers === null)).toBe(true);
    expect(figures.own).toEqual({ share: 60, change: -40 });
  });

  it('is thin under ten live keywords', () => {
    const figures = comparePeers(input(build(fallOf(['own']), 9)));
    expect(figures.status).toBe('thin');
    expect(figures.live).toBe(9);
    expect(figures.days).toEqual([]);
    expect(figures.own).toEqual({ share: null, change: null });
    expect(figures.pool).toBeNull();
    expect(figures.fellLikeYou).toBeNull();
    expect(figures.peers[0]).toMatchObject({ share: null, change: null });
  });

  it('ends the lines on the day before when the last day has no run yet', () => {
    const figures = comparePeers(
      input(
        build((keyword, day, list) =>
          day === 9 ? null : fallOf(['own'])(keyword, day, list),
        ),
      ),
    );
    expect(figures.status).toBe('ready');
    expect(figures.live).toBe(20);
    expect(figures.own).toEqual({ share: 60, change: -40 });
    expect(figures.days.at(-1)).toMatchObject({ date: DAYS[8], own: 60 });
  });

  it('keeps a day without a run between two days with one', () => {
    const figures = comparePeers(
      input(
        build((keyword, day, list) =>
          day === 8 ? null : fallOf(['own'])(keyword, day, list),
        ),
      ),
    );
    expect(figures.days.map(({ date }) => date)).toEqual(WINDOW);
    expect(figures.days[5]).toMatchObject({
      date: DAYS[8],
      live: 20,
      own: 60,
      gained: 0,
      lost: 0,
    });
  });

  it('ends the lines on the last day with a run after a long outage', () => {
    const figures = comparePeers(
      input(
        build((keyword, day, list) =>
          day >= 5
            ? null
            : keyword <= 4 && day >= 4
              ? swap(list, 'own', 'n1')
              : list,
        ),
      ),
    );
    expect(figures.status).toBe('ready');
    expect(figures.days.map(({ date }) => date)).toEqual(DAYS.slice(3, 5));
    expect(figures.own).toEqual({ share: 80, change: -20 });
  });

  it('is thin when no day was counted', () => {
    const figures = comparePeers(input(build(() => null)));
    expect(figures.status).toBe('thin');
    expect(figures.live).toBe(0);
  });

  it('reads an app without keywords in the market', () => {
    const figures = comparePeers(input(new Map(), { tracked: 0, peers: [] }));
    expect(figures.status).toBe('noKeywords');
    expect(figures.days).toEqual([]);
  });

  it('starts a young app where its lists start', () => {
    const figures = comparePeers(
      input(build((_, day, list) => (day >= 6 ? list : null))),
    );
    expect(figures.days[0].date).toBe(DAYS[6]);
    expect(figures.days).toHaveLength(4);
  });

  it('keeps the line within 0 to 100 when keywords are added before a fall', () => {
    const keywords = build((keyword, day, list) => {
      if (keyword > 10) return day >= 6 ? list : null;
      return keyword <= 5 && day >= 5 ? swap(list, 'own', 'n1') : list;
    });
    const figures = comparePeers(input(keywords));
    expect(figures.days.map(({ own }) => own)).toEqual([
      100, 100, 75, 75, 75, 75, 75,
    ]);
    expect(figures.own).toEqual({ share: 75, change: -25 });
    expect(figures.days[2]).toMatchObject({ lost: 5, gained: 0 });
  });

  it('never moves the line for places gained by keywords paused since', () => {
    const keywords = build((keyword, day, list) => {
      if (keyword > 3) return list;
      if (day >= 6) return null;
      return day < 5 ? swap(list, 'own', 'n1') : list;
    });
    const figures = comparePeers(input(keywords));
    expect(figures.live).toBe(17);
    expect(figures.days.map(({ own }) => own)).toEqual([
      100, 100, 100, 100, 100, 100, 100,
    ]);
    expect(figures.own).toEqual({ share: 100, change: 0 });
    expect(figures.days[2]).toMatchObject({ gained: 0, lost: 0 });
  });

  it('keeps the line within 0 to 100 for a keyword back after a gap', () => {
    const keywords = build((keyword, day, list) => {
      if (keyword !== 1) return list;
      if (day === 4) return swap(list, 'own', 'n1');
      return day >= 5 && day <= 8 ? null : list;
    });
    const figures = comparePeers(input(keywords));
    expect(figures.days.map(({ own }) => own)).toEqual([
      100, 100, 100, 100, 100, 100, 100,
    ]);
    expect(figures.own).toEqual({ share: 100, change: 0 });
  });

  it('rounds shares to one decimal', () => {
    const keywords = build(
      (keyword, _, list) =>
        keyword % 3 === 0 ? swap(list, 'own', 'f5') : list,
      30,
    );
    const figures = comparePeers(input(keywords));
    expect(figures.own).toEqual({ share: 66.7, change: 0 });
  });
});
