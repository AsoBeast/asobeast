import { describe, expect, it } from 'vitest';
import { titleNameOf, titleSegmentsOf } from './title-name';

describe('titleNameOf', () => {
  it.each([
    ['Duolingo', 'Duolingo', true],
    ['Forest: Focus Timer', 'Forest', true],
    ['Pic Collage - Layouts', 'Pic Collage', true],
    ['Tic-Tac-Toe', 'Tic-Tac-Toe', true],
    ['Budget Planner Pro', 'Budget Planner Pro', false],
    ['Guess It! Party Game', 'Guess It  Party Game', false],
  ])('reads the name of "%s"', (title, text, standsAlone) => {
    expect(titleNameOf(title)).toEqual({ text, standsAlone });
  });

  it('reads no name in an empty title', () => {
    expect(titleNameOf('').text).toBe('');
  });
});

describe('titleSegmentsOf', () => {
  it.each([
    ['Habit Tracker - Habitify', ['Habit Tracker', 'Habitify']],
    ['Sleep Sounds | Calm', ['Sleep Sounds', 'Calm']],
    ['Wi-Fi Analyzer', ['Wi-Fi Analyzer']],
    ['Penny!: ', ['Penny']],
    ['', []],
  ])('splits "%s" into the parts that hold words', (title, segments) => {
    expect(titleSegmentsOf(title).map((segment) => segment.trim())).toEqual(
      segments,
    );
  });
});
