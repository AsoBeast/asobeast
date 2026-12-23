import { describe, expect, it } from 'vitest';
import { negationTests, withApostrophes } from './negations';

describe('negationTests', () => {
  it.each([
    ['es', 'nunca'],
    ['de', 'kein'],
    ['ms', 'tidak'],
    ['ar', 'ولم'],
    ['en', 'not'],
    ['en', 'no'],
  ])('reads the %s negation %s before a word', (language, word) => {
    expect(negationTests([language]).opens(word)).toBe(true);
  });

  it('reads a negation after the verb only where the language puts it there', () => {
    expect(negationTests(['de']).closes('nicht')).toBe(true);
    expect(negationTests(['tr']).closes('değil')).toBe(true);
    expect(negationTests(['es']).closes('nunca')).toBe(false);
  });

  it('takes no for the Portuguese in the', () => {
    expect(negationTests(['pt']).opens('no')).toBe(false);
    expect(negationTests(['pt']).opens('não')).toBe(true);
  });

  it('reads the negations of the given languages only', () => {
    expect(negationTests(['nl']).opens('nu')).toBe(false);
    expect(negationTests(['ro']).opens('nu')).toBe(true);
  });
});

describe('withApostrophes', () => {
  it('writes a contraction the way people read it', () => {
    expect(withApostrophes('doesnt sync')).toBe("doesn't sync");
    expect(withApostrophes('cant login')).toBe("can't login");
    expect(withApostrophes('want sync')).toBe('want sync');
  });
});
