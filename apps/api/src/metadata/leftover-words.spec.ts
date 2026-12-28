import { contentWordsOf } from '@asobeast/shared';
import { areLeftoverWords } from './leftover-words';

describe('areLeftoverWords', () => {
  const leftover = (keyword: string, added: string) =>
    areLeftoverWords(added, contentWordsOf(keyword));

  it.each([
    ['chess com', 'com'],
    ['level up', 'up'],
    ['c compiler', 'c'],
    ['8 ball pool', '8'],
  ])('leaves out what is left of "%s" when only "%s" is missing', (...pair) => {
    expect(leftover(...pair)).toBe(true);
  });

  it.each([
    ['will maker', 'will'],
    ['tv remote', 'tv'],
    ['4k video', '4k'],
    ['猫 日記', '猫'],
  ])('keeps the word of "%s" that names a thing: "%s"', (...pair) => {
    expect(leftover(...pair)).toBe(false);
  });

  it('never leaves out a whole keyword', () => {
    expect(leftover('com', 'com')).toBe(false);
    expect(leftover('chess com', 'chess com')).toBe(false);
  });
});
