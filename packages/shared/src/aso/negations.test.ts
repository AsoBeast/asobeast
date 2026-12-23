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
    ['en', 'mustnt'],
    ['en', 'hadnt'],
    ['de', 'dont'],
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

  it('takes dont for the French whose, not for an English do not', () => {
    expect(negationTests(['fr']).opens('dont')).toBe(false);
    expect(negationTests(['fr']).opens('doesnt')).toBe(true);
    expect(negationTests(['fr'], ['en']).opens('dont')).toBe(true);
    expect(negationTests(['fr'], []).opens('dont')).toBe(true);
    expect(negationTests(['en', 'fr'], ['fr']).opens('dont')).toBe(false);
  });

  it('reads the negations of the given languages only', () => {
    expect(negationTests(['nl']).opens('nu')).toBe(false);
    expect(negationTests(['ro']).opens('nu')).toBe(true);
  });
});

describe('withApostrophes', () => {
  it('writes a contraction the way people read it', () => {
    expect(withApostrophes('doesnt sync', ['en'])).toBe("doesn't sync");
    expect(withApostrophes('mustnt sync', ['de'])).toBe("mustn't sync");
    expect(withApostrophes('want sync', ['en'])).toBe('want sync');
  });

  it('leaves a French dont inside a phrase and writes the one that opens it', () => {
    expect(withApostrophes('dont sync', ['fr'])).toBe("don't sync");
    expect(withApostrophes('widget dont couleurs', ['fr'])).toBe(
      'widget dont couleurs',
    );
  });
});
