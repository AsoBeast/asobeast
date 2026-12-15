import { latinSpellingOf } from './latin-spelling';

describe('latinSpellingOf', () => {
  it.each([
    ['приват24', 'privat24'],
    ['каспи', 'kaspi'],
    ['дія', 'diya'],
    ['яндекс', 'yandeks'],
    ['щука', 'shchuka'],
    ['каспи bank', 'kaspi bank'],
    ['объём', 'obem'],
  ])('spells %s as %s', (word, latin) => {
    expect(latinSpellingOf(word)).toBe(latin);
  });

  it.each([['kaspi'], ['αθήνα'], ['לאומי'], ['24']])(
    'answers null for %s, which holds no cyrillic letter',
    (word) => {
      expect(latinSpellingOf(word)).toBeNull();
    },
  );
});
