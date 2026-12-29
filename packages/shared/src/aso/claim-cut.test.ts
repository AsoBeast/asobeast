import { describe, expect, it } from 'vitest';
import { withoutClaims } from './claim-cut';

describe('withoutClaims', () => {
  it.each([
    ['best puzzle games', 'puzzle games'],
    ['Free Puzzles', 'puzzles'],
    ['number one planner', 'planner'],
    ['#1 planner', 'planner'],
    ['no. 1 vpn', 'vpn'],
    ['no1 vpn', 'vpn'],
    ['number1 puzzle', 'puzzle'],
    ['best free vpn', 'vpn'],
    ['Best Friend quiz', 'Best Friend quiz'],
    ['sugar free recipes', 'sugar free recipes'],
    ['best app', ''],
    ['top 10 games', 'games'],
    ['best 5 vpn apps', 'vpn apps'],
    ['top 10', ''],
    ['top 2048 games', '2048 games'],
    ['free gluten free recipes', 'gluten free recipes'],
    ['gluten free recipes free', 'gluten free recipes'],
    ['the best free vpn', 'the vpn'],
    ['free #1 vpn', 'vpn'],
    ['free', ''],
    ['best friend best puzzle', 'best friend puzzle'],
    ['best best vpn', 'vpn'],
    ['best friend best puzzle best game', 'best friend puzzle game'],
    ['best puzzle best friend best game', 'puzzle best friend game'],
    ['free gluten free recipes free', 'gluten free recipes'],
  ])('leaves %s as %s', (keyword, rest) => {
    expect(withoutClaims(keyword)).toBe(rest);
  });

  it('keeps the name of the app whole', () => {
    expect(withoutClaims('best buy', ['Best Buy'])).toBe('best buy');
    expect(withoutClaims('best buy best deals', ['Best Buy'])).toBe(
      'best buy deals',
    );
  });
});
