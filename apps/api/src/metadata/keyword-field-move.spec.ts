import { keywordFieldRemoval, withoutWords } from './keyword-field-move';

describe('withoutWords', () => {
  it('takes the words out and drops a phrase left empty', () => {
    expect(withoutWords('habit,tracker,journal', ['habit', 'tracker'])).toBe(
      'journal',
    );
  });

  it('keeps what is left of a phrase', () => {
    expect(withoutWords('habit tracker,journal', ['tracker'])).toBe(
      'habit,journal',
    );
  });

  it('keeps the order of the rest', () => {
    expect(withoutWords('journal,habit,diary', ['habit'])).toBe(
      'journal,diary',
    );
  });

  it('compares words as tokens', () => {
    expect(withoutWords('Habit , Tracker,journal', ['habit', 'tracker'])).toBe(
      'journal',
    );
  });

  it('keeps a phrase holding no moved word as it is written', () => {
    expect(withoutWords("habit,kid's planner", ['habit'])).toBe(
      "kid's planner",
    );
  });

  it('leaves no free word behind in a phrase that loses a word', () => {
    expect(withoutWords("kid's planner,journal", ['kid', 'planner'])).toBe(
      'journal',
    );
    expect(withoutWords('to do list,journal', ['list'])).toBe('do,journal');
    expect(withoutWords('guess the country', ['guess'])).toBe('country');
  });

  it('empties a field every phrase of which moves', () => {
    expect(withoutWords('habit,tracker', ['habit', 'tracker'])).toBe('');
    expect(withoutWords('', ['x'])).toBe('');
  });
});

describe('keywordFieldRemoval', () => {
  it('names the words the field holds in the order of the words', () => {
    expect(
      keywordFieldRemoval('tracker,habit,journal', 'habit tracker'),
    ).toEqual({ field: 'keywordField', words: 'habit,tracker' });
  });

  it('names only the words the field holds', () => {
    expect(keywordFieldRemoval('habit,journal', 'habit tracker')).toEqual({
      field: 'keywordField',
      words: 'habit',
    });
  });

  it('answers null when the field holds none of the words', () => {
    expect(keywordFieldRemoval('journal', 'habit tracker')).toBeNull();
    expect(keywordFieldRemoval('', 'habit tracker')).toBeNull();
  });
});
