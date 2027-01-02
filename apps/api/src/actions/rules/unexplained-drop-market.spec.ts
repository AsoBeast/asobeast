import { dateOf, titleChangedOn } from './rank-drop-replay.fixture';
import { contextApp, rankedSeries } from './rule-context.fixture';
import { explainingChange, Market } from './unexplained-drop-market';

const FIRST_DAY = -20;
const LAST_DAY = 5;
const KEYWORDS = ['kw_1', 'kw_2', 'kw_3', 'kw_4', 'kw_5'];

const fallenOnDayOne = (changedOn: readonly number[]): Market => {
  const positions = Array.from(
    { length: LAST_DAY - FIRST_DAY + 1 },
    (_, day) => (FIRST_DAY + day >= 1 ? 9 : 3),
  );
  const app = contextApp({
    ...rankedSeries(
      'us',
      Object.fromEntries(KEYWORDS.map((id) => [id, positions])),
      dateOf(FIRST_DAY),
    ),
    changeEvents: changedOn.map(titleChangedOn),
  });
  return {
    app,
    country: 'us',
    active: app.trackedKeywords,
    rankDropThreshold: 5,
    searchChanges: [],
    now: new Date(`${dateOf(LAST_DAY)}T03:00:00.000Z`),
  };
};

const explainedBy = (changedOn: readonly number[], seenFrom = 1) =>
  explainingChange(fallenOnDayOne(changedOn), {
    mayStart: dateOf(seenFrom),
    day: dateOf(seenFrom),
  });

describe('explainingChange', () => {
  it('names the newest change before the fall', () => {
    expect(explainedBy([-3, -1])).toBe(dateOf(-1));
  });

  it('passes over a change made after the fall began', () => {
    expect(explainedBy([-1, 2], 3)).toBe(dateOf(-1));
  });

  it('names no change when every one came after the fall began', () => {
    expect(explainedBy([2, 3], 3)).toBeNull();
  });
});
