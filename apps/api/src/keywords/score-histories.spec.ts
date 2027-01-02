import { addDays, DAY_MS } from '../analytics/days';
import { type ScoreHistory, scoresOn, trafficOn } from './score-histories';

const TODAY = new Date('2026-11-03T00:00:00Z');

const ago = (days: number): Date => addDays(TODAY, -days);

const SCORES: ScoreHistory = {
  days: [0, 7, 14].map((days) => ago(days).getTime() / DAY_MS),
  traffic: [40, null, 20],
  difficulty: [4, 3, 2],
};

describe('trafficOn', () => {
  it.each([
    ['the day it was scored', 0, 40],
    ['a day between two scores', 10, 20],
    ['a day whose newest score carries no popularity', 5, null],
    ['a day before the first score', 15, null],
  ])('reads %s', (_, days, traffic) => {
    expect(trafficOn(SCORES, ago(days))).toBe(traffic);
  });

  it('knows nothing of a keyword without a score', () => {
    expect(trafficOn(undefined, TODAY)).toBeNull();
  });
});

describe('scoresOn', () => {
  it('keeps the score each day reads once, newest first', () => {
    expect(scoresOn(SCORES, [ago(8), ago(0), ago(9), ago(30)])).toEqual([
      { date: ago(0), traffic: 40, difficulty: 4 },
      { date: ago(14), traffic: 20, difficulty: 2 },
    ]);
  });

  it('answers none for a keyword without a score', () => {
    expect(scoresOn(undefined, [TODAY])).toEqual([]);
  });
});
