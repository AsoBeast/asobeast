import { describe, expect, it } from 'vitest';
import { withoutClaims } from './claim-cut';

describe('withoutClaims', () => {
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
    expect(withoutClaims(keyword)).toBe(rest);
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
    'best friend best puzzle',
    'best puzzle best friend best game',
  ])('leaves nothing of %s, whose other words are no phrase', (keyword) => {
    expect(withoutClaims(keyword)).toBe('');
  });

  it('reads the small words of the languages of the listing', () => {
    expect(withoutClaims('top de juegos', [], ['es'])).toBe('');
    expect(withoutClaims('top juegos de cartas', [], ['es'])).toBe(
      'juegos de cartas',
    );
    expect(withoutClaims('spiele für free', [], ['de'])).toBe('');
    expect(withoutClaims('best ai chat', [], ['en'])).toBe('ai chat');
  });

  it('keeps the name of the app whole', () => {
    expect(withoutClaims('best buy', ['Best Buy'])).toBe('best buy');
    expect(withoutClaims('best buy deals free', ['Best Buy'])).toBe(
      'best buy deals',
    );
    expect(withoutClaims('best buy best deals', ['Best Buy'])).toBe('');
  });
});
