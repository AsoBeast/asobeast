import { medianOf } from './statistics';

describe('medianOf', () => {
  it.each([
    [[3, 1, 2], 2],
    [[1, 2, 2, 1], 1.5],
    [[], 0],
  ])('answers %j as %p', (values, median) => {
    expect(medianOf(values)).toBe(median);
  });
});
