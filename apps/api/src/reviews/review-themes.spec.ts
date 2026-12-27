import {
  comparedThemes,
  newestFirst,
  REVIEW_THEME_LIMITS,
  reviewThemes,
  themeChange,
  complaintPhraseTest,
  themeIgnoredWords,
  ThemeReview,
} from './review-themes';
import { REVIEW_THEME_FADED_LIMIT } from '@asobeast/shared';

describe('complaintPhraseTest', () => {
  it('needs a word beyond the app name, its kind and filler', () => {
    const isComplaint = complaintPhraseTest('Focus Timer');

    expect(
      ['focus', 'focus timer', 'game', 'one', 'fix', 'back'].filter(
        isComplaint,
      ),
    ).toEqual([]);
    expect(
      ['timer stops', 'fix login', 'update', 'subscription'].filter(
        isComplaint,
      ),
    ).toEqual(['timer stops', 'fix login', 'update', 'subscription']);
  });
});

const OPTIONS = {
  languages: [],
  negativeScoreMax: 2,
  ignored: themeIgnoredWords('Focus Timer'),
};

let nextId = 0;

const review = (text: string, score: number): ThemeReview => ({
  id: `review-${(nextId += 1)}`,
  title: null,
  text,
  score,
});

const times = (count: number, text: string, score: number) =>
  Array.from({ length: count }, () => review(text, score));

const filler = (count: number) => times(count, 'Dark mode', 5);

const phrasesOf = (themes: { phrase: string }[]) =>
  themes.map((theme) => theme.phrase);

const PRAISED = times(14, 'Dark mode', 5);

describe('reviewThemes', () => {
  const complaintsOf = (reviews: ThemeReview[], languages: string[]) =>
    phrasesOf(
      reviewThemes(reviews, reviews, { ...OPTIONS, languages }).filter(
        (theme) => theme.kind === 'complaint',
      ),
    );

  it('never names a theme that starts or ends with a function word of the storefront language', () => {
    const reviews = [
      ...times(6, 'Coś nie działa zamiast aktualizacji', 1),
      ...PRAISED,
    ];

    expect(complaintsOf(reviews, ['pl'])).toEqual([
      'nie działa zamiast aktualizacji',
    ]);
  });

  it('never ends a theme with now', () => {
    const reviews = [...times(6, 'Crashes now', 1), ...PRAISED];

    expect(complaintsOf(reviews, [])).toEqual(['crashes']);
  });

  it('names a phrase of low rated reviews a complaint and one of high rated reviews praise', () => {
    const reviews = [
      ...times(6, 'Sync fails', 1),
      ...PRAISED,
      ...times(2, 'Battery drain', 1),
      ...times(4, 'Battery drain', 5),
    ];

    expect(reviewThemes(reviews, reviews, OPTIONS)).toEqual([
      { phrase: 'sync fails', kind: 'complaint', mentions: 6, negative: 6 },
      { phrase: 'dark mode', kind: 'praise', mentions: 14, negative: 0 },
    ]);
  });

  it('judges a phrase against every review of the period and counts the reviews shown', () => {
    const negative = times(6, 'Sync fails', 1);
    const baseline = [...negative, ...PRAISED];

    expect(reviewThemes(baseline, negative, OPTIONS)).toEqual([
      { phrase: 'sync fails', kind: 'complaint', mentions: 6, negative: 6 },
    ]);
    expect(reviewThemes(baseline, negative.slice(0, 1), OPTIONS)).toEqual([]);
  });

  it('keeps a shorter phrase only when it reaches beyond the longer one', () => {
    const reviews = [
      ...times(3, 'Battery drain overnight', 1),
      ...times(3, 'Battery hungry', 1),
      ...PRAISED,
    ];

    expect(
      phrasesOf(reviewThemes(reviews, reviews, OPTIONS)).filter((phrase) =>
        phrase.startsWith('battery'),
      ),
    ).toEqual(['battery', 'battery drain overnight', 'battery hungry']);
  });

  it('joins overlapping words into the one phrase that holds them', () => {
    const reviews = [
      ...times(2, 'I encountered a fatal error today', 1),
      ...PRAISED,
    ];

    expect(phrasesOf(reviewThemes(reviews, reviews, OPTIONS))).toContain(
      'encountered a fatal error',
    );
  });

  it('never starts or ends a phrase with the app name or a filler word', () => {
    const reviews = [
      ...times(4, 'Focus Timer keeps crashing every time', 1),
      ...PRAISED,
    ];

    expect(phrasesOf(reviewThemes(reviews, reviews, OPTIONS))).toEqual([
      'crashing',
      'dark mode',
    ]);
  });

  it("leaves out the function words of each review's own language", () => {
    const reviews = [
      ...times(4, 'La aplicación se cierra cuando abro el chat que uso', 1),
      ...PRAISED,
    ];
    const phrases = phrasesOf(reviewThemes(reviews, reviews, OPTIONS));

    for (const word of ['que', 'el', 'se', 'cuando']) {
      expect(phrases).not.toContain(word);
    }
  });

  it('leaves out the function words of two languages a short review ties between', () => {
    const reviews = [
      ...times(4, 'La aplicación se cierra sola. Que mal servicio.', 1),
      ...PRAISED,
    ];

    expect(complaintsOf(reviews, [])).toEqual([
      'aplicación se cierra sola',
      'mal servicio',
    ]);
  });

  it('leaves out the spanish function words of a real short review the guess cannot place', () => {
    const reviews = [
      ...times(4, 'Basuea Como puede ser que no aregles sus bugs', 1),
      ...PRAISED,
    ];

    expect(complaintsOf(reviews, [])).toEqual([
      'basuea como puede',
      'no aregles sus bugs',
    ]);
  });

  it('leaves out the function words of a russian review in any storefront', () => {
    const reviews = [
      ...times(6, 'Вылетает при запуске для всех', 1),
      ...PRAISED,
    ];

    expect(complaintsOf(reviews, [])).toEqual(['вылетает при запуске']);
  });

  it('keeps a russian negation at the edge of a theme as it keeps a german or polish one', () => {
    const reviews = [
      ...times(6, 'Не работает синхронизация на телефоне', 1),
      ...PRAISED,
    ];

    expect(complaintsOf(reviews, [])).toEqual([
      'не работает синхронизация',
      'синхронизация на телефоне',
    ]);
  });

  it('leaves out the function words of a korean review', () => {
    const reviews = [...times(6, '그리고 앱이 자꾸 꺼집니다', 1), ...PRAISED];

    expect(complaintsOf(reviews, [])).toEqual(['앱이 자꾸 꺼집니다']);
  });

  it('reads a short english review as before', () => {
    const reviews = [
      ...times(4, 'Great app but it crashes a lot', 1),
      ...PRAISED,
    ];

    expect(complaintsOf(reviews, [])).toEqual(['crashes']);
  });

  it('keeps a shorter phrase a filter leaves without its longer one', () => {
    const baseline = [
      ...times(10, 'Crashes on launch constantly', 1),
      ...times(3, 'Crashes', 2),
      ...times(20, 'Dark mode', 5),
    ];
    const twoStar = baseline.filter((review) => review.score === 2);

    expect(reviewThemes(baseline, twoStar, OPTIONS)).toEqual([
      { phrase: 'crashes', kind: 'complaint', mentions: 3, negative: 3 },
    ]);
  });

  it('still names complaints when most reviews of the period are low rated', () => {
    const reviews = [
      ...times(20, 'Crash after update', 1),
      ...times(8, 'Slow sync', 1),
      ...times(2, 'Dark mode', 5),
    ];
    const themes = reviewThemes(reviews, reviews, OPTIONS);

    expect(
      themes
        .filter((theme) => theme.kind === 'complaint')
        .map((theme) => theme.phrase),
    ).toEqual(['crash after update', 'slow sync']);
  });

  it('names praise when every review is high rated', () => {
    const praise = [...times(8, 'Dark mode', 5), ...times(3, 'Widgets', 4)];

    expect(reviewThemes(praise, praise, OPTIONS)).toEqual([
      { phrase: 'dark mode', kind: 'praise', mentions: 8, negative: 0 },
      { phrase: 'widgets', kind: 'praise', mentions: 3, negative: 0 },
    ]);
  });

  it('answers at most the limit of each kind', () => {
    const words = Array.from({ length: 9 }, (_, index) => `fault${index}x`);
    const reviews = [
      ...words.flatMap((word) => times(4, word, 1)),
      ...times(100, 'Dark mode', 5),
    ];
    const themes = reviewThemes(reviews, reviews, OPTIONS);

    expect(themes.filter((theme) => theme.kind === 'complaint')).toHaveLength(
      REVIEW_THEME_LIMITS.complaint,
    );
  });

  it('answers nothing for no reviews or a single one', () => {
    const one = times(1, 'Sync fails', 1);

    expect(reviewThemes([], [], OPTIONS)).toEqual([]);
    expect(reviewThemes(one, one, OPTIONS)).toEqual([]);
  });
});

describe('reviewThemes with negations and short words', () => {
  const themesOf = (
    texts: Record<string, number>,
    languages: readonly string[],
    praise = 'Rapido y claro',
  ) => {
    const low = Object.entries(texts).flatMap(([text, count]) =>
      Array.from({ length: count }, () => text),
    );
    const reviews = [
      ...low.map((text, index) => ({
        id: `low-${index}`,
        title: null,
        text,
        score: 1,
      })),
      ...Array.from({ length: 60 }, (_, index) => ({
        id: `high-${index}`,
        title: null,
        text: praise,
        score: 5,
      })),
    ];
    return reviewThemes(reviews, reviews, {
      languages,
      negativeScoreMax: 2,
      ignored: themeIgnoredWords('Focus Timer'),
    })
      .filter(({ kind }) => kind === 'complaint')
      .map(({ phrase, mentions }) => [phrase, mentions]);
  };

  it.each([
    ['es', 'No funciona la cuenta', 'no funciona la cuenta'],
    ['ar', 'التطبيق لا يعمل', 'لا يعمل'],
    ['id', 'Tidak bisa login', 'tidak bisa login'],
    ['en', 'It does not sync', 'not sync'],
    ['en', "It doesn't sync", "doesn't sync"],
    ['en', 'It doesn’t sync', "doesn't sync"],
    ['en', 'I cant login', "can't login"],
    ['en', "The widget won't open", "widget won't open"],
    ['en', 'Not working', 'not working'],
    ['ar', 'التطبيق ولم يفتح', 'ولم يفتح'],
    ['de', 'Die Suche findet nichts', 'suche findet nichts'],
    [
      'de',
      'Synchronisation funktioniert nicht',
      'synchronisation funktioniert nicht',
    ],
    ['fr', 'La synchro ne marche pas', 'synchro ne marche pas'],
    ['pl', 'Logowanie nie działa', 'logowanie nie działa'],
  ])('keeps the negation of a %s complaint', (language, text, phrase) => {
    expect(themesOf({ [text]: 9 }, [language])).toEqual([[phrase, 9]]);
  });

  it('never shows a mostly negated phrase without its negation', () => {
    const themes = themesOf({ 'No me funciona la cuenta': 9 }, ['es']);

    expect(themes).toContainEqual(['no me funciona', 9]);
    expect(themes).not.toContainEqual(['funciona la cuenta', 9]);
  });

  it('still shows a phrase that is negated only now and then', () => {
    const themes = themesOf(
      { 'Cuenta bloqueada': 8, 'No tengo cuenta bloqueada': 2 },
      ['es'],
    );

    expect(themes).toContainEqual(['cuenta bloqueada', 10]);
  });

  it.each([
    ['ja', '広告'],
    ['zh', '闪退'],
    ['ko', '오류'],
  ])('reads a %s word of two characters', (language, word) => {
    expect(themesOf({ [word]: 12 }, [language])).toEqual([[word, 12]]);
  });

  it.each([
    ['ja', '最高'],
    ['zh', '很好'],
    ['ko', '최악'],
    ['en', 'tv'],
  ])('leaves out %s words that say nothing', (language, word) => {
    expect(themesOf({ [word]: 12 }, [language])).toEqual([]);
  });

  it('counts every review the quoted search lists, whatever language it is in', () => {
    const reviews = [
      ...times(9, 'No login. It is broken', 1),
      ...times(3, 'Problema no login', 1),
      ...times(60, 'Dark mode', 5),
    ];

    expect(
      reviewThemes(reviews, reviews, { ...OPTIONS, languages: ['en'] }).find(
        ({ phrase }) => phrase === 'no login',
      ),
    ).toMatchObject({ mentions: 12, negative: 12 });
  });

  const themesOn = (languages: string[], text: string) => {
    const reviews = [...times(6, text, 1), ...PRAISED];
    return phrasesOf(
      reviewThemes(reviews, reviews, { ...OPTIONS, languages }),
    ).filter((phrase) => phrase !== 'dark mode');
  };

  it.each([[['fr']], [['en', 'fr']]])(
    'takes no French dont for a negation on %j',
    (languages) => {
      const phrases = themesOn(
        languages,
        'Un widget dont les couleurs changent',
      );

      expect(phrases.length).toBeGreaterThan(0);
      expect(phrases.join(' ')).not.toContain("don't");
      expect(phrases.some((phrase) => phrase.startsWith('dont'))).toBe(false);
    },
  );

  it.each([
    'Plusieurs bugs, dont synchronisation',
    'Quelques bugs, dont synchronisation',
  ])('adds no negation to the French %s', (text) => {
    const phrases = themesOn(['fr'], text);

    expect(phrases.join(' ')).toContain('synchronisation');
    expect(phrases.join(' ')).not.toContain("don't");
  });

  it.each([
    ["Don't sync", "don't sync"],
    ["The widgets don't sync with the cloud", 'widgets dont sync'],
  ])('keeps the negation of %s on a French storefront', (text, phrase) => {
    expect(themesOn(['fr'], text)).toContain(phrase);
    expect(themesOn(['fr'], text)).not.toContain('sync');
  });

  it.each([
    [['en'], 'Dont sync', "don't sync"],
    [['de'], 'Dont sync', "don't sync"],
    [['fr'], 'Dont sync', "don't sync"],
    [['en'], 'I dont sync', "don't sync"],
    [['en'], 'Dont work', "don't work"],
    [['en'], 'I dont like it. Dont sync', "don't sync"],
  ])(
    'keeps the negation of a short review on %j that says %s',
    (languages, text, phrase) => {
      expect(themesOn(languages, text)).toEqual([phrase]);
    },
  );

  it('counts a contraction with and without its apostrophe as one phrase', () => {
    expect(
      themesOf({ "It doesn't sync": 6, 'It doesnt sync': 3 }, ['en']),
    ).toEqual([["doesn't sync", 9]]);
  });

  it.each([
    ['a Portuguese no', ['pt'], 'Problema no login', 'problema no login'],
    ['a Dutch en', [], 'Hangt en crasht', 'hangt en crasht'],
    ['a Swedish en', ['fi'], 'Väntar en uppdatering', 'väntar en uppdatering'],
  ])('takes %s for no negation', (_, languages, text, phrase) => {
    expect(themesOf({ [text]: 9 }, languages)).toEqual([[phrase, 9]]);
  });

  it('drops the informal function words of Indonesian reviews', () => {
    const phrases = themesOf({ 'tapi saldo hilang padahal udah transfer': 6 }, [
      'id',
    ]).map(([phrase]) => phrase as string);

    expect(phrases.length).toBeGreaterThan(0);
    for (const phrase of phrases) {
      const words = phrase.split(' ');
      expect(['tapi', 'padahal', 'udah']).not.toContain(words[0]);
      expect(['tapi', 'padahal', 'udah']).not.toContain(words.at(-1));
    }
  });
});

describe('themeIgnoredWords', () => {
  it('ignores the words of the app name and works without one', () => {
    expect(themeIgnoredWords('Where Am I?').has('where')).toBe(true);
    expect(themeIgnoredWords(null).has('good')).toBe(true);
    expect(themeIgnoredWords(null).has('')).toBe(false);
  });
});

describe('newestFirst', () => {
  const dated = (id: string, iso: string | null) => ({
    id,
    reviewedAt: iso ? new Date(iso) : null,
  });

  it('merges pending and stored reviews newest first', () => {
    const stored = [
      dated('s2', '2026-11-02T10:00:00.000Z'),
      dated('s1', '2026-11-01T10:00:00.000Z'),
    ];
    const pending = [dated('p1', '2026-11-01T20:00:00.000Z')];

    expect(newestFirst(stored, pending, 10).map(({ id }) => id)).toEqual([
      's2',
      'p1',
      's1',
    ]);
  });

  it('keeps the stored order among reviews of the same instant and puts the pending one first', () => {
    const instant = '2026-11-02T10:00:00.000Z';
    const stored = [dated('s9', instant), dated('s3', instant)];

    expect(
      newestFirst(stored, [dated('p1', instant)], 10).map(({ id }) => id),
    ).toEqual(['p1', 's9', 's3']);
  });

  it('puts undated reviews last, pending or stored', () => {
    const stored = [dated('s1', null), dated('s2', '2026-11-01T10:00:00.000Z')];
    const pending = [dated('p1', null)];

    expect(newestFirst(stored, pending, 10).map(({ id }) => id)).toEqual([
      's2',
      'p1',
      's1',
    ]);
  });

  it('cuts the merged list to take', () => {
    const stored = [
      dated('s2', '2026-11-02T10:00:00.000Z'),
      dated('s1', '2026-11-01T10:00:00.000Z'),
    ];

    expect(
      newestFirst(stored, [dated('p1', '2026-11-03T10:00:00.000Z')], 2).map(
        ({ id }) => id,
      ),
    ).toEqual(['p1', 's2']);
  });

  it('returns the stored reviews unchanged when nothing is pending', () => {
    const stored = [
      { id: 'a', reviewedAt: undefined },
      { id: 'b', reviewedAt: undefined },
      { id: 'c', reviewedAt: undefined },
    ];

    const merged = newestFirst(stored, [], 10);

    expect(merged).toEqual(stored);
    merged.forEach((review, index) => expect(review).toBe(stored[index]));
  });
});

describe('themeChange', () => {
  it.each([
    ['at the minimum', 5, 100, 0, 100, 'new'],
    ['under the minimum', 4, 100, 0, 100, 'steady'],
    ['exactly double', 100, 1_000, 50, 1_000, 'rising'],
    ['less than double', 9, 100, 5, 100, 'steady'],
    ['four times as many, under the minimum', 4, 100, 1, 100, 'steady'],
    ['exactly half', 50, 1_000, 100, 1_000, 'fading'],
    ['more than half', 6, 100, 10, 100, 'steady'],
    ['gone', 0, 100, 5, 100, 'fading'],
    ['gone, under the minimum', 0, 100, 4, 100, 'steady'],
    ['three times the count, the same share', 30, 300, 10, 100, 'steady'],
    ['fewer mentions, double the share', 10, 50, 40, 400, 'rising'],
    ['the larger share rests on one review', 6, 500, 1, 20, 'steady'],
    ['nothing on either side', 0, 20, 0, 20, 'steady'],
    ['enough on both sides', 5, 20, 0, 20, 'new'],
    ['too small an earlier period to miss it', 5, 500, 0, 20, 'steady'],
    ['clear at this size', 12, 100, 4, 100, 'rising'],
    ['a double that chance often makes', 10, 100, 5, 100, 'steady'],
    ['a half that chance often makes', 5, 100, 10, 100, 'steady'],
  ])(
    '%s: %i of %i against %i of %i is %s',
    (_, mentions, reviews, previousMentions, previousReviews, change) => {
      expect(
        themeChange(
          { mentions, reviews },
          { mentions: previousMentions, reviews: previousReviews },
        ),
      ).toBe(change);
    },
  );
});

describe('comparedThemes', () => {
  const compare = (
    period: ThemeReview[],
    previous: ThemeReview[],
    shown: ThemeReview[] = period,
  ) => comparedThemes({ period, shown, previous }, OPTIONS);

  it('answers nothing with fewer than twenty reviews in either period', () => {
    expect(compare(filler(19), filler(20))).toBeNull();
    expect(compare(filler(20), filler(19))).toBeNull();
    expect(compare(filler(20), filler(20))).not.toBeNull();
  });

  it('counts over the two periods, never over the reviews on screen', () => {
    const syncFails = times(10, 'Sync fails', 1);

    expect(
      compare([...syncFails, ...filler(30)], filler(40), syncFails.slice(0, 2))
        ?.themes,
    ).toEqual([
      {
        phrase: 'sync fails',
        kind: 'complaint',
        mentions: 2,
        negative: 2,
        change: 'new',
        periodMentions: 10,
        previousMentions: 0,
      },
    ]);
  });

  it('counts a phrase that stood inside a longer one before', () => {
    const period = [
      ...times(5, 'Crash daily', 1),
      ...times(5, 'Crash overnight', 1),
      ...filler(30),
    ];
    const previous = [...times(10, 'Crash after update', 1), ...filler(30)];

    expect(
      compare(period, previous)?.themes.find(
        ({ phrase }) => phrase === 'crash',
      ),
    ).toMatchObject({
      change: 'steady',
      periodMentions: 10,
      previousMentions: 10,
    });
  });

  it('lists a theme that faded', () => {
    expect(
      compare(filler(40), [...times(8, 'Sync fails', 1), ...filler(32)])?.faded,
    ).toEqual([
      {
        phrase: 'sync fails',
        kind: 'complaint',
        periodMentions: 0,
        previousMentions: 8,
      },
    ]);
  });

  it('does not call a complaint faded when only its wording changed', () => {
    const compared = compare(
      [...times(10, 'Got a fatal error', 1), ...filler(30)],
      [...times(10, 'Encountered a fatal error', 1), ...filler(30)],
    );

    expect(compared?.faded).toEqual([]);
    expect(
      compared?.themes.find(({ phrase }) => phrase === 'fatal error'),
    ).toMatchObject({ change: 'steady' });
  });

  it('lists at most three faded themes, complaints first', () => {
    const previous = [
      ...['flickers', 'stutters', 'overheats', 'vanishes'].flatMap((word) =>
        times(14, word, 1),
      ),
      ...filler(100),
    ];
    const faded = compare(times(100, 'Widgets', 5), previous)?.faded ?? [];

    expect(faded).toHaveLength(REVIEW_THEME_FADED_LIMIT);
    expect(faded.map(({ kind }) => kind)).toEqual([
      'complaint',
      'complaint',
      'complaint',
    ]);
  });

  it('never lists a theme twice', () => {
    const previous = [...times(14, 'Sync fails', 1), ...filler(100)];
    const period = [...times(2, 'Sync fails', 1), ...filler(100)];
    const compared = compare(period, previous);

    expect(
      compared?.themes.find(({ phrase }) => phrase === 'sync fails'),
    ).toMatchObject({ change: 'fading', periodMentions: 2 });
    expect(compared?.faded).toEqual([]);
  });

  it('counts the text on screen when a review was edited between the reads', () => {
    const syncFails = times(10, 'Sync fails', 1);
    const edited = syncFails.map((read, index) =>
      index < 7 ? { ...read, text: 'Battery drains' } : read,
    );

    expect(
      compare([...syncFails, ...filler(30)], filler(40), edited)?.themes,
    ).toMatchObject([
      { phrase: 'sync fails', mentions: 3, periodMentions: 10 },
    ]);
  });

  it('tells a word moved from the text to the title apart', () => {
    const read = times(10, 'fails today', 1).map((each) => ({
      ...each,
      title: 'Sync',
    }));
    const edited = read.map((each, index) =>
      index < 3 ? { ...each, title: 'Sync fails', text: 'today' } : each,
    );
    const mentionsOf = (shown: ThemeReview[]) =>
      compare([...edited, ...filler(30)], filler(40), shown)?.themes.find(
        ({ phrase }) => phrase === 'sync fails',
      )?.mentions;

    expect(mentionsOf(edited)).toBe(3);
    expect(mentionsOf(read)).toBeUndefined();
  });

  it('lists a faded theme when nothing stands out now', () => {
    const compared = compare(
      filler(40),
      [...times(8, 'Sync fails', 1), ...filler(32)],
      [],
    );

    expect(compared?.themes).toEqual([]);
    expect(phrasesOf(compared?.faded ?? [])).toEqual(['sync fails']);
  });
});
