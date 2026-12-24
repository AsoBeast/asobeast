import { describe, expect, it } from 'vitest';
import {
  contentWordsOf,
  freeWordsOf,
  GENERIC_WORDS,
  isContainedInPresent,
  isFormOfPresent,
  readApart,
  wordsToAdd,
} from './free-words';

describe('readApart', () => {
  it.each([
    ['to do list', ['do', 'list']],
    ['how to draw', ['how', 'draw']],
    ["kid's planner", ['kid', 'planner']],
    ['photo collage editor', ['photo', 'editor']],
  ])('reads the added words of "%s" as no phrase', (keyword, words) => {
    expect(readApart(keyword, words)).toBe(true);
  });

  it.each([
    ['photo editor', ['photo', 'editor']],
    ['free vpn', ['vpn']],
    ['photo editor app', ['photo', 'editor']],
    ['best photo editor', ['photo', 'editor']],
    ['to do list', ['list']],
    ['учёт и бюджет', ['учёт', 'и', 'бюджет']],
  ])('reads the added words of "%s" as they stand', (keyword, words) => {
    expect(readApart(keyword, words)).toBe(false);
  });
});

describe('freeWordsOf', () => {
  it.each([
    ['to do list', ['to']],
    ['guess the country', ['the']],
    ["kid's planner", ['s']],
    ['kid’s planner', ['s']],
    ["don't stop", ['t']],
    ['loan app', ['app']],
    ['free notes', ['free']],
    ['kid s planner', ['s']],
    ['you re welcome', ['re']],
    ['we ll meet', ['ll']],
    ['they ve won', ['ve']],
    ['don t stop', ['t']],
    ['can t stop', ['t']],
    ['won t stop', ['t']],
    ['galaxy s pen', ['s']],
    ['all in one', ['in']],
    ['the best of the west', ['of', 'the']],
    ['salt and pepper', ['and']],
    ['fish with chips from home', ['from', 'with']],
    ['on the go', ['the']],
    ['by the sea', ['the']],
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
    'do not disturb',
    'will maker',
    'over 50 dating',
    'off road games',
    'design t shirt',
    'or',
    'rock or paper',
    'at home',
    'no limit',
    'can opener',
    'on dakika',
    'at yarışı',
    'or massif',
    'on y va',
    'no hay',
  ])('keeps every word of "%s"', (keyword) => {
    expect(freeWordsOf(keyword).size).toBe(0);
  });

  it('shares the generic words of the lint', () => {
    expect([...GENERIC_WORDS].sort()).toEqual(['app', 'apps', 'free']);
  });
});

describe('contentWordsOf', () => {
  it.each([
    ["you're welcome", ['you', 'welcome']],
    ['we’ll meet', ['we', 'meet']],
    ["they've won", ['they', 'won']],
  ])('leaves out the contraction ending of "%s"', (keyword, content) => {
    expect(contentWordsOf(keyword)).toEqual(content);
  });

  it('leaves out every free word and repeats', () => {
    expect(contentWordsOf('free apps')).toEqual([]);
    expect(contentWordsOf('to do list')).toEqual(['do', 'list']);
    expect(contentWordsOf('list of list')).toEqual(['list']);
  });

  it('judges a contraction ending by each place it stands', () => {
    expect(contentWordsOf('t shirt can t')).toEqual(['t', 'shirt', 'can']);
    expect(contentWordsOf("t shirt can't")).toEqual(['t', 'shirt', 'can']);
    expect(contentWordsOf("s kid's")).toEqual(['s', 'kid']);
    expect(contentWordsOf('we d love we’d')).toEqual(['we', 'd', 'love']);
    expect(contentWordsOf("WE'LL meet")).toEqual(['we', 'meet']);
    expect(contentWordsOf('kidʼs games')).toEqual(['kidʼs', 'games']);
    expect(contentWordsOf('donʼt starve')).toEqual(['donʼt', 'starve']);
  });

  it('keeps the content words a function word list used to drop', () => {
    expect(contentWordsOf('do not disturb')).toEqual(['do', 'not', 'disturb']);
    expect(contentWordsOf('all in one')).toEqual(['all', 'one']);
    expect(contentWordsOf('off road games')).toEqual(['off', 'road', 'games']);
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

  it('reads a spaceless word inside a listing word', () => {
    expect(isFormOfPresent('家計簿', new Set(['家計簿アプリ']))).toBe(true);
  });
});

describe('isContainedInPresent', () => {
  it.each([
    ['家計簿', '家計簿アプリ', true],
    ['貯金', '家計簿アプリ', false],
    ['อาหาร', 'สูตรอาหารไทย', true],
    ['계좌이체', '계좌이체를', true],
    ['계좌', '계좌이체를', false],
    ['lab', 'photolab', false],
  ])('reads "%s" inside "%s" as %s', (word, token, contained) => {
    expect(isContainedInPresent(word, new Set([token]))).toBe(contained);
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
    ['to do list', [], ['do', 'list']],
    ['do not disturb', ['disturb'], ['do', 'not']],
    ['over 50 dating', ['dating'], ['over', '50']],
    ['家計簿 貯金', ['家計簿アプリ'], ['貯金']],
    ['家計簿 貯金', ['家計簿アプリ', '貯金'], []],
    ['계좌이체 한도', ['계좌이체를'], ['한도']],
  ])('adds to "%s" only what the listing lacks', (keyword, present, added) => {
    expect(wordsToAdd(keyword, new Set(present))).toEqual(added);
  });
});
