import { describe, expect, it } from 'vitest';
import {
  contentWordsOf,
  freeWordsOf,
  GENERIC_WORDS,
  isFormOfPresent,
  wordsToAdd,
} from './free-words';

describe('freeWordsOf', () => {
  it.each([
    ['to do list', ['to', 'do']],
    ['guess the country', ['the']],
    ["kid's planner", ['s']],
    ['kid’s planner', ['s']],
    ["don't stop", ['t']],
    ['loan app', ['app']],
    ['free notes', ['free']],
    ['kid s planner', ['s']],
    ['you re welcome', ['you', 're']],
    ['we ll meet', ['we', 'll']],
    ['they ve won', ['they', 've']],
    ['don t stop', ['t']],
  ])('answers the free words of "%s"', (keyword, free) => {
    expect([...freeWordsOf(keyword)].sort()).toEqual([...free].sort());
  });

  it.each([
    'vitamin d',
    'c programming',
    'video download',
    'best notes',
    'new york',
    'get fit',
    's pen notes',
    'model t',
  ])('keeps every word of "%s"', (keyword) => {
    expect(freeWordsOf(keyword).size).toBe(0);
  });

  it('shares the generic words of the lint', () => {
    expect([...GENERIC_WORDS].sort()).toEqual(['app', 'apps', 'free']);
  });
});

describe('contentWordsOf', () => {
  it.each([
    ["you're welcome", ['welcome']],
    ['we’ll meet', ['meet']],
    ["they've won", ['won']],
  ])('leaves out the contraction ending of "%s"', (keyword, content) => {
    expect(contentWordsOf(keyword)).toEqual(content);
  });

  it('leaves out every free word and repeats', () => {
    expect(contentWordsOf('free apps')).toEqual([]);
    expect(contentWordsOf('to do list')).toEqual(['list']);
    expect(contentWordsOf('list of list')).toEqual(['list']);
  });
});

describe('isFormOfPresent', () => {
  it('reads a plural or a singular of a present word', () => {
    expect(isFormOfPresent('games', new Set(['game']))).toBe(true);
    expect(isFormOfPresent('teaser', new Set(['teasers']))).toBe(true);
    expect(isFormOfPresent('game', new Set(['game']))).toBe(false);
  });

  it('never reads a word that only ends in s as a plural', () => {
    expect(isFormOfPresent('news', new Set(['new']))).toBe(false);
  });
});

describe('wordsToAdd', () => {
  it.each([
    ['dating apps', ['tinder', 'dating', 'app', 'date', 'chat'], []],
    ['puzzle games', ['notably', 'puzzle', 'game'], []],
    ['brain teaser', ['brain', 'teasers', 'daily'], []],
    ['guess the country', [], ['guess', 'country']],
    ["kid's planner", [], ['kid', 'planner']],
    ['habit tracker', ['habit'], ['tracker']],
  ])('adds to "%s" only what the listing lacks', (keyword, present, added) => {
    expect(wordsToAdd(keyword, new Set(present))).toEqual(added);
  });
});
