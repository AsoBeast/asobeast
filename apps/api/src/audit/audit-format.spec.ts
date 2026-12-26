import { counted, daysAgo, formatCount, formatStars } from './audit-format';

describe('counted', () => {
  it.each([
    [0, '0 reviews'],
    [1, '1 review'],
    [2, '2 reviews'],
    [1200, '1,200 reviews'],
  ])('writes %i as %s', (count, text) => {
    expect(counted(count, 'review')).toBe(text);
  });
});

describe('daysAgo', () => {
  it.each([
    [0, 'today'],
    [1, '1 day ago'],
    [1234, '1,234 days ago'],
  ])('writes %i as %s', (days, text) => {
    expect(daysAgo(days)).toBe(text);
  });
});

describe('formatCount', () => {
  it.each([
    [0, '0'],
    [341, '341'],
    [1000, '1,000'],
    [30853, '30,853'],
    [17322322, '17,322,322'],
    [328427.5, '328,427.5'],
  ])('writes %s as %s', (value, text) => {
    expect(formatCount(value)).toBe(text);
  });
});

describe('formatStars', () => {
  it.each([
    [4.68104, '4.68'],
    [4.5, '4.50'],
    [5, '5.00'],
  ])('writes %s as %s', (value, text) => {
    expect(formatStars(value)).toBe(text);
  });
});
