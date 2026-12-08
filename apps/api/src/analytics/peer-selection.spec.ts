import { addDays, toDateKey } from './days';
import { DayLists } from './peer-presence';
import { overlapFloor, PEER_LIMIT, selectPeers } from './peer-selection';

const DAYS = Array.from({ length: 10 }, (_, offset) =>
  toDateKey(addDays(new Date('2026-11-01'), offset)),
);
const WINDOW = DAYS.slice(3);

type ListOf = (keyword: number, day: number) => readonly string[] | null;

const build = (listOf: ListOf, count = 20): Map<string, DayLists> =>
  new Map(
    Array.from({ length: count }, (_, index) => {
      const keyword = index + 1;
      const lists = DAYS.flatMap((day, offset) => {
        const list = listOf(keyword, offset);
        return list === null ? [] : [[day, list] as const];
      });
      return [`k${keyword}`, new Map(lists)] as const;
    }),
  );

const idsOf = (keywords: Map<string, DayLists>, competitors: string[] = []) =>
  selectPeers(keywords, WINDOW, 'own', competitors).map(
    ({ storeAppId }) => storeAppId,
  );

describe('overlapFloor', () => {
  it('asks for 5 keywords or 5 percent of them, whichever is more', () => {
    expect(overlapFloor(20)).toBe(5);
    expect(overlapFloor(100)).toBe(5);
    expect(overlapFloor(101)).toBe(6);
    expect(overlapFloor(400)).toBe(20);
  });
});

describe('selectPeers', () => {
  it('leaves out an app seen only on the lead days', () => {
    const keywords = build((_, day) => (day <= 2 ? ['own', 'lead'] : ['own']));
    expect(idsOf(keywords)).toEqual([]);
  });

  it('lists every tracked competitor first, even one never seen', () => {
    const keywords = build(() => ['own', 'p1']);
    const peers = selectPeers(keywords, WINDOW, 'own', ['ghost']);
    expect(peers[0]).toEqual({
      storeAppId: 'ghost',
      presence: 0,
      overlap: 0,
      competitor: true,
      eligible: false,
    });
    expect(peers[1]).toEqual({
      storeAppId: 'p1',
      presence: 140,
      overlap: 20,
      competitor: false,
      eligible: true,
    });
  });

  it('orders the competitors by presence', () => {
    const keywords = build((keyword) =>
      keyword <= 10 ? ['own', 'c1', 'c2'] : ['own', 'c2'],
    );
    expect(idsOf(keywords, ['c1', 'c2'])).toEqual(['c2', 'c1']);
  });

  it('never lists the app itself', () => {
    const keywords = build(() => ['own', 'p1']);
    expect(idsOf(keywords, ['own'])).toEqual(['p1']);
  });

  it('keeps the apps with the most presence up to the limit', () => {
    const apps = Array.from({ length: 14 }, (_, index) => `a${index + 1}`);
    const keywords = build((keyword) => [
      'own',
      ...apps.filter((_, index) => keyword <= 6 + index),
    ]);
    const expected = [...apps].reverse().slice(0, PEER_LIMIT);
    expect(idsOf(keywords)).toEqual(expected);
  });

  it('breaks a tie of presence by store app id', () => {
    const keywords = build(() => ['own', 'b', 'a']);
    expect(idsOf(keywords)).toEqual(['a', 'b']);
  });

  it('lists only an app above the overlap floor', () => {
    const under = build((keyword) =>
      keyword <= 4 ? ['own', 'rare'] : ['own'],
    );
    const peersUnder = selectPeers(under, WINDOW, 'own', []);
    expect(peersUnder).toEqual([]);
    const at = build((keyword) => (keyword <= 5 ? ['own', 'rare'] : ['own']));
    expect(selectPeers(at, WINDOW, 'own', [])).toEqual([
      {
        storeAppId: 'rare',
        presence: 35,
        overlap: 5,
        competitor: false,
        eligible: true,
      },
    ]);
  });

  it('counts presence over days and overlap over keywords', () => {
    const under = build((keyword) =>
      keyword <= 4 ? ['own', 'rare'] : ['own'],
    );
    const tally = selectPeers(under, WINDOW, 'own', ['rare']);
    expect(tally).toEqual([
      {
        storeAppId: 'rare',
        presence: 28,
        overlap: 4,
        competitor: true,
        eligible: false,
      },
    ]);
  });
});
