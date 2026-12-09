import {
  accentSiblings,
  skippedForSibling,
  yieldsToRepresentative,
} from './accent-siblings';

const item = (
  keywordId: string,
  text: string,
  country = 'us',
  active = true,
) => ({
  keywordId,
  text,
  country,
  active,
});

describe('accentSiblings', () => {
  it('groups two spellings under the marked one', () => {
    const groups = accentSiblings([
      item('kw_2', 'turkiye'),
      item('kw_1', 'türkiye'),
    ]);
    const group = { representativeId: 'kw_1', memberIds: ['kw_2', 'kw_1'] };
    expect(groups.get('kw_1')).toEqual(group);
    expect(groups.get('kw_2')).toEqual(group);
  });

  it('prefers marks over the lower id', () => {
    const groups = accentSiblings([
      item('kw_9', 'türkiye'),
      item('kw_1', 'turkiye'),
    ]);
    expect(groups.get('kw_1')?.representativeId).toBe('kw_9');
  });

  it('reads only accents as marks, not case or punctuation', () => {
    const groups = accentSiblings([
      item('kw_1', 'Cafe-Bar'),
      item('kw_9', 'café bar'),
    ]);
    expect(groups.get('kw_1')?.representativeId).toBe('kw_9');
  });

  it('picks the lowest id among marked spellings', () => {
    const groups = accentSiblings([item('kw_5', 'café'), item('kw_2', 'cafè')]);
    expect(groups.get('kw_5')).toEqual({
      representativeId: 'kw_2',
      memberIds: ['kw_5', 'kw_2'],
    });
  });

  it.each([
    [
      'two markets',
      [item('kw_1', 'türkiye', 'tr'), item('kw_2', 'turkiye', 'de')],
    ],
    [
      'a paused spelling',
      [item('kw_1', 'türkiye'), item('kw_2', 'turkiye', 'us', false)],
    ],
    ['a lone keyword', [item('kw_1', 'türkiye')]],
    ['one spelling twice', [item('kw_1', 'turkiye'), item('kw_2', 'turkiye')]],
    [
      'more than accents apart',
      [item('kw_1', 'türkiye'), item('kw_2', 'turkiye haberleri')],
    ],
  ])('groups nothing across %s', (_name, keywords) => {
    expect(accentSiblings(keywords).size).toBe(0);
  });

  it('groups a phrase of several words', () => {
    expect(
      accentSiblings([item('kw_1', 'banca móvil'), item('kw_2', 'banca movil')])
        .size,
    ).toBe(2);
  });
});

describe('skippedForSibling', () => {
  const groups = accentSiblings([
    item('kw_1', 'türkiye'),
    item('kw_2', 'turkiye'),
  ]);
  const none = () => false;

  it('skips the sibling and keeps the representative', () => {
    expect(skippedForSibling(groups, 'kw_2', none)).toBe(true);
    expect(skippedForSibling(groups, 'kw_1', none)).toBe(false);
  });

  it('skips the representative once a sibling is covered', () => {
    expect(skippedForSibling(groups, 'kw_1', (id) => id === 'kw_2')).toBe(true);
  });

  it('never skips a keyword with no group nor asks its coverage', () => {
    const isCovered = jest.fn().mockReturnValue(true);
    expect(skippedForSibling(groups, 'kw_3', isCovered)).toBe(false);
    expect(isCovered).not.toHaveBeenCalled();
  });
});

describe('yieldsToRepresentative', () => {
  const groups = accentSiblings([
    item('kw_1', 'türkiye'),
    item('kw_2', 'turkiye'),
  ]);

  it('yields while the representative qualifies', () => {
    expect(yieldsToRepresentative(groups, 'kw_2', () => true)).toBe(true);
    expect(yieldsToRepresentative(groups, 'kw_2', () => false)).toBe(false);
  });

  it('never yields the representative itself', () => {
    expect(yieldsToRepresentative(groups, 'kw_1', () => true)).toBe(false);
  });
});
