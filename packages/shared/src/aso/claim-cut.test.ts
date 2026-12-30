import { describe, expect, it } from 'vitest';
import { cutClaims } from './claim-cut';

const phraseLeftOf = (...cut: Parameters<typeof cutClaims>): string => {
  const { text, readsAlone } = cutClaims(...cut);
  return readsAlone ? text : '';
};

describe('cutClaims', () => {
  it.each([
    ['best puzzle games', 'puzzle games'],
    ['Free Puzzles', 'puzzles'],
    ['puzzle games free', 'puzzle games'],
    ['number one planner', 'planner'],
    ['#1 planner', 'planner'],
    ['no. 1 vpn', 'vpn'],
    ['no1 vpn', 'vpn'],
    ['number1 puzzle', 'puzzle'],
    ['best free vpn', 'vpn'],
    ['best sudoku free', 'sudoku'],
    ['free #1 vpn', 'vpn'],
    ['best best vpn', 'vpn'],
    ['Best Friend quiz', 'Best Friend quiz'],
    ['sugar free recipes', 'sugar free recipes'],
    ['free gluten free recipes', 'gluten free recipes'],
    ['gluten free recipes free', 'gluten free recipes'],
    ['free gluten free recipes free', 'gluten free recipes'],
    ['free fall game free', 'free fall game'],
    ['free 4k wallpapers', '4k wallpapers'],
    ['free things to do', 'things to do'],
    ['best games 2026', 'games 2026'],
    ['best jeux de cartes', 'jeux de cartes'],
    ['best 麻将', '麻将'],
    ['back pain free', 'back pain'],
  ])('leaves %s as %s', (keyword, rest) => {
    expect(phraseLeftOf(keyword)).toBe(rest);
  });

  it.each([
    'free',
    'best app',
    'top 10',
    '100% free sudoku',
    'sudoku 100% free',
    'free of charge sudoku',
    'sudoku free of charge',
    'games for free',
    'top 40 radio',
    'top 10 games',
    'top ten games',
    'top thirteen games',
    'top forty radio',
    'best thousand games',
    'best 5 vpn apps',
    'best 8 ball pool',
    'top 2048 games',
    'free 2 player games',
    'best buy coupons',
    'top rated puzzle games',
    'best selling books',
    'free trial vpn',
    'personal best',
    'my personal best',
    'personal best tracker',
    'pain free',
    'vpn #1',
    'puzzle games free offline',
    'the best free vpn',
    'free 40 radio free',
    'free of charge free',
    'sudoku free puzzle free',
    'best friend best puzzle',
    'best puzzle best friend best game',
  ])('leaves nothing of %s, whose other words are no phrase', (keyword) => {
    expect(phraseLeftOf(keyword)).toBe('');
  });

  it.each([
    ['sudoku free', 'sudoku'],
    ['free 8 ball pool', '8 ball pool'],
    ['free of charge sudoku', 'of charge sudoku'],
    ['top puzzle games for free', 'puzzle games for'],
    ['best buy best coupons', 'buy coupons'],
    ['puzzle games free offline', 'puzzle games offline'],
    ['unlimited free vpn', 'unlimited vpn'],
    ['sudoku best', 'sudoku'],
    ['free of', ''],
    ['best', ''],
  ])('says that what is left of %s does not read alone', (keyword, text) => {
    expect(cutClaims(keyword)).toEqual({ text, readsAlone: false });
  });

  it('reads the small words of the languages of the listing', () => {
    expect(phraseLeftOf('top de juegos', [], ['es'])).toBe('');
    expect(phraseLeftOf('top juegos de cartas', [], ['es'])).toBe(
      'juegos de cartas',
    );
    expect(phraseLeftOf('spiele für free', [], ['de'])).toBe('');
    expect(phraseLeftOf('best ai chat', [], ['en'])).toBe('ai chat');
  });

  it('keeps the name of the app whole', () => {
    expect(phraseLeftOf('best buy', ['Best Buy'])).toBe('best buy');
    expect(phraseLeftOf('best buy deals free', ['Best Buy'])).toBe(
      'best buy deals',
    );
    expect(phraseLeftOf('best buy best deals', ['Best Buy'])).toBe('');
  });
});
