import { searchKey, tokenize } from '@asobeast/shared';
import * as brandWords from './brand-words';
import type { BrandName } from './brand-words';
import { rivalNameFinder } from './rival-names';

jest.mock('./brand-words', () => {
  const actual = jest.requireActual<typeof brandWords>('./brand-words');
  return { ...actual, containsName: jest.fn(actual.containsName) };
});

const { containsName } = jest.requireActual<typeof brandWords>('./brand-words');

const wordsOf = (text: string): string[] => tokenize(text).map(searchKey);

const everyPair =
  (names: readonly BrandName[]) =>
  (words: readonly string[]): boolean =>
    names.some((name) => containsName(words, name));

const compared = jest.mocked(brandWords.containsName);

describe('rivalNameFinder', () => {
  it.each([
    ['the name itself', 'halyk', 'halyk переводы'],
    ['a plural of the name', 'headspace', 'headspaces app'],
    ['the name in its singular', 'headspaces', 'headspace app'],
    ['a plural in ies', 'candy', 'candies game'],
    ['a stem with another ending', 'перевозка', 'перевозки грузов'],
    ['every word of the name in another order', 'my bank', 'bank for my kids'],
    ['a joined name written apart', 'homebank', 'home bank kz'],
    ['a name of two words written joined', 'home bank', 'homebank kz'],
    ['a joined name split elsewhere', 'home bank', 'hom ebank'],
    ['a japanese name inside a word', '楽天', '楽天市場 アプリ'],
    ['a korean name inside a word', '토스', '토스뱅크 송금'],
    ['a thai name inside a word', 'กสิกร', 'แอปกสิกรไทย'],
    ['a stem inside a word of two scripts', 'переводы', 'переводы楽 онлайн'],
    ['a chinese name with a latin word', '微信 pay', 'pay 微信支付'],
  ])('finds %s', (_case, name, keyword) => {
    expect(rivalNameFinder([wordsOf(name)])(wordsOf(keyword))).toBe(true);
    expect(containsName(wordsOf(keyword), wordsOf(name))).toBe(true);
  });

  it.each([
    ['a name that misses one word', 'my bank', 'bank loans'],
    ['a stem that is too short', 'карта', 'карты метро'],
    ['a longer word that starts the same', 'headspace', 'headspacer'],
    ['a joined name under four characters', 'a bc', 'abc news'],
    ['another japanese name', '楽天', '天楽 アプリ'],
    ['nothing in an empty keyword', 'halyk', ''],
  ])('finds no %s', (_case, name, keyword) => {
    expect(rivalNameFinder([wordsOf(name)])(wordsOf(keyword))).toBe(false);
    expect(containsName(wordsOf(keyword), wordsOf(name))).toBe(false);
  });

  it('finds nothing without a name', () => {
    expect(rivalNameFinder([])(['halyk'])).toBe(false);
  });
});

describe('rivalNameFinder beside a comparison of every pair', () => {
  const VOCABULARIES = {
    latin:
      'bank banks home my app apps candy candies buzz buzzes box boxes fit fitness fitnesses a b ab abc pay'.split(
        ' ',
      ),
    cyrillic:
      'перевод переводы переводчик переводами перевозка перевозки перевозкам карта карты банкинг банкинга банк'.split(
        ' ',
      ),
    unsegmented:
      '楽天 楽天市場 市場 楽 微信 微信支付 支付 토스 토스뱅크 뱅크 กสิกร กสิกรไทย ไทย'.split(
        ' ',
      ),
  };
  const mixed = Object.values(VOCABULARIES).flat();

  const generatorOf = (seed: number) => {
    let state = seed;
    return (below: number): number => {
      state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
      return Math.floor((state / 2_147_483_648) * below);
    };
  };

  const phrases = (
    vocabulary: readonly string[],
    count: number,
    longest: number,
    seed: number,
  ): string[][] => {
    const next = generatorOf(seed);
    return Array.from({ length: count }, () =>
      Array.from({ length: next(longest) + 1 }, () => {
        const word = vocabulary[next(vocabulary.length)];
        return next(6) === 0
          ? word + vocabulary[next(vocabulary.length)]
          : word;
      }),
    );
  };

  it.each([
    ['latin', VOCABULARIES.latin],
    ['cyrillic', VOCABULARIES.cyrillic],
    ['unsegmented', VOCABULARIES.unsegmented],
    ['mixed', mixed],
  ])('answers the same over %s words', (_name, vocabulary) => {
    const answers = new Set<boolean>();
    for (let seed = 1; seed <= 40; seed += 1) {
      const names = phrases(vocabulary, 3, 3, seed);
      const finds = rivalNameFinder(names);
      const reference = everyPair(names);
      for (const words of phrases(vocabulary, 60, 4, seed + 1_000)) {
        const expected = reference(words);
        answers.add(expected);
        expect({ names, words, found: finds(words) }).toEqual({
          names,
          words,
          found: expected,
        });
      }
    }
    expect(answers.size).toBe(2);
  });
});

describe('the work of rivalNameFinder', () => {
  const syllables = [
    'ka',
    'lo',
    'mi',
    'ru',
    'te',
    'vo',
    'za',
    'pe',
    'ni',
    'du',
  ];
  const wordAt = (index: number, letters: readonly string[]): string =>
    [1_000, 100, 10, 1]
      .map((place) => letters[Math.floor(index / place) % 10])
      .join('');

  it.each([
    ['latin', syllables, 'bank'],
    ['chinese', [...'天地人日月山水火土木'], '银行'],
  ])('compares few pairs of a long %s list', (_script, letters, sharedWord) => {
    const names = Array.from({ length: 2_000 }, (_, index) => [
      wordAt(index, letters),
      sharedWord,
    ]);
    const finds = rivalNameFinder(names);
    compared.mockClear();

    for (let index = 0; index < 10_000; index += 1) {
      finds([sharedWord, wordAt(9_999 - index, letters)]);
    }

    expect(compared.mock.calls.length).toBeLessThan(20_000);
  });

  it('compares few pairs of latin names that begin with the same letters', () => {
    const wordOf = (index: number) => `fitness${wordAt(index, syllables)}`;
    const finds = rivalNameFinder(
      Array.from({ length: 2_000 }, (_, index) => [wordOf(index)]),
    );
    compared.mockClear();

    for (let index = 0; index < 10_000; index += 1) finds([wordOf(index)]);

    expect(compared.mock.calls.length).toBeLessThan(20_000);
  });

  it('stops at the first name a keyword holds', () => {
    const finds = rivalNameFinder(
      Array.from({ length: 2_000 }, (_, index) => ['楽天', `店${index}`]),
    );
    compared.mockClear();

    expect(finds(['楽天市場', '店0'])).toBe(true);

    expect(compared).toHaveBeenCalledTimes(1);
  });
});
