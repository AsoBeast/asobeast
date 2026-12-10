import {
  accentSiblings,
  SiblingFacts,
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
    const group = { representativeId: 'kw_1', memberIds: ['kw_1', 'kw_2'] };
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
      memberIds: ['kw_2', 'kw_5'],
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

describe('stroke letters', () => {
  it.each([
    ['ví điện tử', 'vi dien tu', 'vn'],
    ['złoty', 'zloty', 'pl'],
    ['straße', 'strasse', 'de'],
    ['søk', 'sok', 'no'],
    ['ışık', 'isik', 'tr'],
  ])(
    'groups %s with %s under the marked spelling',
    (marked, plain, country) => {
      const groups = accentSiblings([
        item('kw_2', plain, country),
        item('kw_1', marked, country),
      ]);
      expect(groups.get('kw_2')).toEqual({
        representativeId: 'kw_1',
        memberIds: ['kw_1', 'kw_2'],
      });
    },
  );
});

describe('skippedForSibling', () => {
  const groups = accentSiblings([
    item('kw_1', 'türkiye'),
    item('kw_2', 'turkiye'),
  ]);
  const facts = (
    settled: readonly string[] = [],
    qualifying: readonly string[] = ['kw_1', 'kw_2'],
  ): SiblingFacts => ({
    settles: (id) => settled.includes(id),
    qualifies: (id) => qualifying.includes(id),
  });

  it('skips the sibling and keeps the representative', () => {
    expect(skippedForSibling(groups, 'kw_2', facts())).toBe(true);
    expect(skippedForSibling(groups, 'kw_1', facts())).toBe(false);
  });

  it('skips the representative once a sibling is covered', () => {
    expect(skippedForSibling(groups, 'kw_1', facts(['kw_2']))).toBe(true);
  });

  it('skips the group when any spelling ranks well', () => {
    expect(skippedForSibling(groups, 'kw_1', facts(['kw_1']))).toBe(true);
    expect(skippedForSibling(groups, 'kw_2', facts(['kw_1']))).toBe(true);
  });

  it('advises the next spelling when the representative does not qualify', () => {
    expect(skippedForSibling(groups, 'kw_2', facts([], ['kw_2']))).toBe(false);
    expect(skippedForSibling(groups, 'kw_1', facts([], ['kw_2']))).toBe(true);
  });

  it('advises the representative when both qualify', () => {
    expect(skippedForSibling(groups, 'kw_1', facts())).toBe(false);
    expect(skippedForSibling(groups, 'kw_2', facts())).toBe(true);
  });

  it('never skips a keyword with no group nor asks its facts', () => {
    const settles = jest.fn().mockReturnValue(true);
    const qualifies = jest.fn().mockReturnValue(false);
    expect(skippedForSibling(groups, 'kw_3', { settles, qualifies })).toBe(
      false,
    );
    expect(settles).not.toHaveBeenCalled();
    expect(qualifies).not.toHaveBeenCalled();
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
