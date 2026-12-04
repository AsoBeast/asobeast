import { medianDeviation, medianOf } from './statistics';

describe('medianOf', () => {
  it.each([
    [[3, 1, 2], 2],
    [[1, 2, 2, 1], 1.5],
    [[], 0],
  ])('answers %j as %p', (values, median) => {
    expect(medianOf(values)).toBe(median);
  });
});

describe('medianDeviation', () => {
  it.each([
    [[], 0],
    [[1, 1, 5], 0],
    [[1, 2, 3, 4, 9], 1],
  ])('answers %j as %p', (values, deviation) => {
    expect(medianDeviation(values)).toBe(deviation);
  });
});
