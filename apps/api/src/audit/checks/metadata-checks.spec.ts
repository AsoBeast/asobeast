import { MetadataField, PlacementBlock } from '@asobeast/shared';
import {
  appStoreContext,
  competitor,
  keyword,
  playContext,
} from '../audit-context.fixture';
import type { KeywordPlacement } from '../../metadata/keyword-placements';
import { type AuditKeyword, countPhrase } from '../audit-scoring';
import {
  descriptionChecks,
  keywordFieldChecks,
  shortDescriptionChecks,
  subtitleChecks,
  titleChecks,
} from './metadata-checks';

const priority = [
  keyword('geo quiz', 'primary', 80),
  keyword('map game', 'secondary', 60),
];

const placed = (
  field: MetadataField,
  words: string,
  blockedBy: PlacementBlock[] = [],
): KeywordPlacement => ({
  field,
  words,
  needs: words.length,
  free: 60,
  room: true,
  after: null,
  blockedBy,
});

const checkOf = (
  checks: ReturnType<typeof shortDescriptionChecks>,
  id: string,
) => checks.find((item) => item.id === id);

describe('shortDescriptionChecks', () => {
  it.each([
    ['', 0],
    ['x'.repeat(59), 6.9],
    ['x'.repeat(60), 7],
    ['x'.repeat(76), 7],
    ['x'.repeat(77), 10],
    ['x'.repeat(80), 10],
  ])(
    'scores a short description of %s characters on length',
    (summary, score) => {
      const checks = shortDescriptionChecks(
        playContext({ summary, keywords: priority }),
      );

      expect(checkOf(checks, 'short-description-length')?.score).toBe(score);
    },
  );

  it('names the priority keyword to add', () => {
    const checks = shortDescriptionChecks(
      playContext({
        summary: 'Travel the world from your sofa every day',
        keywords: priority,
      }),
    );
    const coverage = checkOf(checks, 'short-description-keyword');

    expect(coverage?.score).toBe(0);
    expect(coverage?.advice?.title).toBe(
      'Add “geo quiz” to your short description',
    );
  });

  describe('when a keyword cannot go into the short description', () => {
    const vpn = [
      keyword('free vpn', 'primary', 80),
      keyword('secure vpn', 'secondary', 60),
    ];
    const blocked = new Map([
      ['free vpn', [placed('shortDescription', 'free vpn', ['policy-term'])]],
      ['secure vpn', [placed('shortDescription', 'secure vpn')]],
    ]);

    it('short description advice skips a keyword the short description cannot take', () => {
      const checks = shortDescriptionChecks(
        playContext({
          summary: 'Browse privately',
          keywords: vpn,
          placements: blocked,
        }),
      );

      expect(checkOf(checks, 'short-description-keyword')?.advice?.title).toBe(
        'Add “secure vpn” to your short description',
      );
    });

    it('short description advice is null when no priority keyword fits', () => {
      const checks = shortDescriptionChecks(
        playContext({
          summary: 'Browse privately',
          keywords: vpn,
          placements: new Map([
            ...blocked,
            [
              'secure vpn',
              [placed('shortDescription', 'secure vpn', ['policy-term'])],
            ],
          ]),
        }),
      );

      expect(checkOf(checks, 'short-description-keyword')).toMatchObject({
        score: 0,
        advice: null,
      });
    });

    it('scores do not change', () => {
      const score = (placements?: Map<string, KeywordPlacement[]>) =>
        checkOf(
          shortDescriptionChecks(
            playContext({
              summary: 'A secure vpn for every network',
              keywords: vpn,
              ...(placements ? { placements } : {}),
            }),
          ),
          'short-description-keyword',
        )?.score;

      expect(score(blocked)).toBe(score());
    });
  });

  it('fails a short description with a call to action', () => {
    const checks = shortDescriptionChecks(
      playContext({
        summary: 'Download now, the #1 geo quiz',
        keywords: priority,
      }),
    );

    expect(checkOf(checks, 'short-description-policy')?.status).toBe('fail');
  });

  it('passes the policy check for a term that makes no claim', () => {
    const checks = shortDescriptionChecks(
      playContext({
        summary: 'Find homes for sale and rent near you',
        keywords: priority,
      }),
    );

    expect(checkOf(checks, 'short-description-policy')).toMatchObject({
      score: 10,
      detail: 'No claims or calls to action found.',
      advice: null,
    });
  });

  it('scores a short description that covers two priority keywords', () => {
    const checks = shortDescriptionChecks(
      playContext({
        summary: 'A geo quiz and map game for curious travellers',
        keywords: priority,
      }),
    );

    expect(checkOf(checks, 'short-description-keyword')?.score).toBe(10);
  });

  it('waits for tracked keywords instead of scoring coverage', () => {
    const checks = shortDescriptionChecks(
      playContext({ summary: 'Travel the world from your sofa every day' }),
    );

    expect(checkOf(checks, 'short-description-keyword')).toMatchObject({
      score: null,
      status: 'unanswered',
      unlock: { kind: 'keywords' },
    });
  });

  it('omits the repetition and policy checks for an empty short description', () => {
    const ids = shortDescriptionChecks(playContext({ summary: '' })).map(
      (item) => item.id,
    );

    expect(ids).toEqual([
      'short-description-keyword',
      'short-description-length',
    ]);
  });

  it('scores a title repeat as a warning, not an error', () => {
    const checks = shortDescriptionChecks(
      playContext({
        title: 'Allegro: zakupy online',
        summary:
          'Zakupy online, płatności, dostawa i zwroty w jednej aplikacji',
        keywords: priority,
      }),
    );

    expect(checkOf(checks, 'short-description-no-repetition')).toMatchObject({
      score: 6,
      detail: '2 words repeat the title.',
    });
    expect(
      checkOf(
        shortDescriptionChecks(
          playContext({
            title: 'Allegro: zakupy online',
            summary: 'Zakupy i zwroty',
            keywords: priority,
          }),
        ),
        'short-description-no-repetition',
      )?.detail,
    ).toBe('1 word repeats the title.');
  });
});

const titleKeywords = [
  keyword('geo quiz', 'primary', 90),
  keyword('geography game', 'primary', 70),
  keyword('world map', 'secondary', 50),
];

const titleCheck = (context: Parameters<typeof titleChecks>[0], id: string) =>
  titleChecks(context).find((item) => item.id === id);

describe('titleChecks', () => {
  it('names the primary keyword it found', () => {
    expect(
      titleCheck(
        appStoreContext({
          title: 'Where Am I? Geo Quiz',
          keywords: titleKeywords,
        }),
        'title-keyword',
      ),
    ).toMatchObject({
      score: 10,
      detail: 'The title contains \u201cgeo quiz\u201d, a primary keyword.',
    });
  });

  it('names the primary keywords it missed, and advises the strongest', () => {
    expect(
      titleCheck(
        appStoreContext({ title: 'Where Am I?', keywords: titleKeywords }),
        'title-keyword',
      ),
    ).toMatchObject({
      score: 0,
      detail:
        'None of your primary keywords appear in the title: \u201cgeo quiz\u201d, \u201cgeography game\u201d.',
      advice: { title: 'Put \u201cgeo quiz\u201d in your title' },
    });
  });
  it.each([
    [
      'Telegram',
      ['focus', 'telegram messaging focus'],
      4,
      'The title has “telegram” from “telegram messaging focus”, but not the whole phrase.',
    ],
    [
      'Geo Map',
      ['geo quiz map'],
      4,
      'The title has “geo”, “map” from “geo quiz map”, but not the whole phrase.',
    ],
    [
      'Tracker for Habit',
      ['habit tracker'],
      7,
      'The title has every word of “habit tracker”, but not the whole phrase.',
    ],
  ])(
    'says the title %s holds only part of a primary keyword',
    (title, texts, score, detail) => {
      const keywords = texts.map((text, index) =>
        keyword(text, 'primary', 90 - index * 20),
      );

      expect(
        titleCheck(appStoreContext({ title, keywords }), 'title-keyword'),
      ).toMatchObject({ score, detail });
    },
  );

  it('names a repeated word of a partly matched keyword once', () => {
    const result = titleCheck(
      appStoreContext({
        title: 'Quiz',
        keywords: [keyword('quiz quiz map', 'primary', 90)],
      }),
      'title-keyword',
    );

    expect(result?.detail).toBe(
      'The title has “quiz” from “quiz quiz map”, but not the whole phrase.',
    );
    expect(result?.advice?.fix).toMatch(
      /^Add “map” and put the words in that order/,
    );
  });

  it('advises completing the partly matched phrase, not a different keyword', () => {
    const result = titleCheck(
      appStoreContext({
        title: 'Telegram',
        keywords: [
          keyword('focus', 'primary', 90),
          keyword('telegram messaging focus', 'primary', 70),
        ],
      }),
      'title-keyword',
    );

    expect(result).toMatchObject({
      status: 'warn',
      advice: {
        title: 'Put the whole phrase “telegram messaging focus” in your title',
        fix: 'Add “messaging”, “focus” and put the words in that order so the title carries “telegram messaging focus” as one phrase within 30 characters, keeping your brand first if people already search for it.',
      },
    });
  });

  it('asks to reorder the title when its words are out of the phrase order', () => {
    const result = titleCheck(
      appStoreContext({
        title: 'Map Geo',
        keywords: [keyword('geo quiz map', 'primary', 90)],
      }),
      'title-keyword',
    );

    expect(result?.advice?.fix).toBe(
      'Add “quiz” and put the words in that order so the title carries “geo quiz map” as one phrase within 30 characters, keeping your brand first if people already search for it.',
    );
  });

  it('gives no advice when every word is present, because that scores as a pass', () => {
    const result = titleCheck(
      appStoreContext({
        title: 'Tracker for Habit',
        keywords: [keyword('habit tracker', 'primary', 90)],
      }),
      'title-keyword',
    );

    expect(result).toMatchObject({ status: 'pass', advice: null });
  });

  it.each([
    [99_999, 0],
    [100_000, 4],
    [999_999, 4],
    [1_000_000, 8],
  ])('scores a brand led title with %i ratings as %i', (ratingCount, score) => {
    expect(
      titleCheck(
        appStoreContext({
          title: 'LinkedIn',
          ratingCount,
          keywords: titleKeywords,
        }),
        'title-keyword',
      )?.score,
    ).toBe(score);
  });

  it('does not match a keyword hidden inside a longer word', () => {
    expect(
      titleCheck(
        appStoreContext({
          title: 'Smart Detail',
          keywords: [
            keyword('art', 'primary', 90),
            keyword('ai', 'primary', 80),
          ],
        }),
        'title-keyword',
      )?.score,
    ).toBe(0);
  });

  it('waits for scored keywords instead of guessing a primary keyword', () => {
    expect(
      titleCheck(appStoreContext({ title: 'Where Am I?' }), 'title-keyword'),
    ).toMatchObject({
      score: null,
      status: 'unanswered',
      unlock: { kind: 'keywords' },
    });
  });

  it('does not pass uniqueness without competitors', () => {
    expect(
      titleCheck(
        appStoreContext({ title: 'Where Am I? Geo Quiz' }),
        'title-uniqueness',
      ),
    ).toMatchObject({
      score: null,
      status: 'unanswered',
      unlock: {
        kind: 'competitors',
        label: 'Add competitors to compare titles',
      },
    });
  });

  it('proposes the best uncovered keyword that still fits the unused characters', () => {
    expect(
      titleCheck(
        appStoreContext({
          title: 'Where Am I? Quiz',
          keywords: titleKeywords,
        }),
        'title-length',
      )?.advice?.fix,
    ).toBe(
      'Add \u201cgeo quiz\u201d (8 characters), your best uncovered keyword that still fits.',
    );
  });

  it('skips a keyword coverage counts as covered', () => {
    expect(
      titleCheck(
        appStoreContext({
          title: 'Where Am I? Quiz',
          subtitle: 'Geo trivia',
          keywords: [
            keyword('geo quiz', 'primary', 90, { uncovered: false }),
            keyword('world map', 'secondary', 50),
          ],
        }),
        'title-length',
      )?.advice?.fix,
    ).toBe(
      'Add \u201cworld map\u201d (9 characters), your best uncovered keyword that still fits.',
    );
  });

  it('gives no length advice to a title that uses 27 characters', () => {
    expect(
      titleCheck(
        appStoreContext({
          title: 'Where Am I? Map Quiz Trivia',
          keywords: titleKeywords,
        }),
        'title-length',
      )?.advice,
    ).toBeNull();
  });

  it('flags a Google Play claim in the title', () => {
    const check = titleChecks(
      playContext({ title: 'Best Geo Quiz Game', keywords: titleKeywords }),
    ).find((item) => item.id === 'title-policy');

    expect(check?.status).toBe('warn');
    expect(check?.advice?.title).toBe(
      'Remove \u201cbest\u201d from your title',
    );
  });

  it('reads no claim in a Google Play title that is the name of the app', () => {
    const policyOf = (ownNames?: string[]) =>
      titleChecks(
        playContext({
          title: 'Free Fire',
          keywords: titleKeywords,
          ...(ownNames ? { ownNames } : {}),
        }),
      ).find((item) => item.id === 'title-policy');

    const named = policyOf(['Garena', 'com', 'dts', 'freefireth']);
    expect(named?.status).toBe('pass');
    expect(named?.advice).toBeNull();
    const unnamed = policyOf();
    expect(unnamed?.status).toBe('warn');
    expect(unnamed?.advice?.title).toBe(
      'Remove \u201cfree\u201d from your title',
    );
  });

  it('weighs a Google Play title term that makes no claim lighter than a claim', () => {
    const policyOf = (title: string) =>
      titleChecks(playContext({ title, keywords: titleKeywords })).find(
        (item) => item.id === 'title-policy',
      );
    const sale = policyOf('Zillow: Homes for Sale & Rent');
    const claim = policyOf('Best Geo Quiz Game');

    expect(sale?.detail).toBe('1 policy or formatting issue found.');
    expect(sale?.score).toBeGreaterThan(claim?.score ?? 10);
  });

  it('asks to check a Google Play title term that makes no claim', () => {
    const check = titleChecks(
      playContext({ title: 'New Homes for Sale', keywords: titleKeywords }),
    ).find((item) => item.id === 'title-policy');

    expect(check?.advice).toEqual({
      title: 'Check \u201cnew\u201d in your title',
      fix: '"new" may read as a claim on Google Play; keep it out of a sentence that sells.',
    });
  });
});

describe('subtitleChecks', () => {
  it('scores two priority keywords outside the title as full marks', () => {
    const checks = subtitleChecks(
      appStoreContext({
        title: 'Where Am I?',
        subtitle: 'Geo quiz and world map',
        keywords: titleKeywords,
      }),
    );

    expect(checks.find((item) => item.id === 'subtitle-keyword')?.score).toBe(
      10,
    );
  });

  it('advises writing a subtitle when it is empty, and omits repetition', () => {
    const checks = subtitleChecks(
      appStoreContext({ title: 'Where Am I?', keywords: titleKeywords }),
    );

    expect(checks.map((item) => item.id)).toEqual([
      'subtitle-keyword',
      'subtitle-length',
    ]);
    expect(
      checks.find((item) => item.id === 'subtitle-length')?.advice?.title,
    ).toBe('Add a subtitle');
  });

  it('scores and advises nothing on a subtitle that was not read', () => {
    const checks = subtitleChecks(
      appStoreContext({
        title: 'Where Am I?',
        subtitle: null,
        subtitleUnread: true,
        keywords: titleKeywords,
      }),
    );

    expect(checks).toEqual([
      expect.objectContaining({
        id: 'subtitle-read',
        score: null,
        status: 'unanswered',
        detail:
          'The subtitle could not be read from the App Store, so it is not scored. The next refresh tries again.',
        unlock: null,
        advice: null,
      }),
    ]);
  });

  it('never advises a claim for a title or a subtitle', () => {
    const claims = [
      keyword('best puzzle games', 'primary', 90, { uncovered: true }),
      keyword('free puzzles', 'primary', 80, { uncovered: true }),
    ];
    const adviceOf = (keywords: AuditKeyword[]) =>
      [
        ...titleChecks(
          appStoreContext({ title: 'Blocks', subtitle: '', keywords }),
        ),
        ...titleChecks(playContext({ title: 'Blocks', keywords })),
        ...subtitleChecks(
          appStoreContext({ title: 'Blocks', subtitle: 'Fun', keywords }),
        ).filter(({ id }) => id === 'subtitle-length'),
      ]
        .map(({ advice }) => `${advice?.title} ${advice?.fix}`)
        .join(' ');

    expect(adviceOf(claims)).not.toMatch(/best puzzle|free puzzles/);
    expect(
      adviceOf([
        ...claims,
        keyword('block puzzle', 'primary', 70, { uncovered: true }),
      ]),
    ).toContain('Add \u201cblock puzzle\u201d');
  });

  describe('a keyword that makes a claim', () => {
    const claiming = [
      keyword('best puzzle games', 'primary', 90),
      keyword('free puzzles', 'primary', 80),
      keyword('puzzle games', 'primary', 70),
    ];

    it('scores the title on the words it may carry', () => {
      const titleOf = (title: string, keywords = claiming) =>
        checkOf(
          titleChecks(appStoreContext({ title, keywords })),
          'title-keyword',
        );

      expect(titleOf('Blocks')?.detail).toBe(
        'None of your primary keywords appear in the title: \u201cpuzzle games\u201d, \u201cpuzzles\u201d.',
      );
      expect(titleOf('Blocks')?.advice?.title).toBe(
        'Put \u201cpuzzle games\u201d in your title',
      );
      expect(titleOf('Blocks: Puzzle Games')?.score).toBe(10);
      expect(
        titleOf('Blocks', [keyword('best app', 'primary', 90)])?.score,
      ).toBeNull();
    });

    it('still judges a paid app on the other words of a free keyword', () => {
      const checksOf = (title: string) =>
        checkOf(
          titleChecks(
            appStoreContext({
              title,
              paid: true,
              keywords: [keyword('free puzzle games', 'primary', 90)],
            }),
          ),
          'title-keyword',
        );

      expect(checksOf('Puzzle Games')?.score).toBe(10);
      expect(checksOf('Blocks')?.advice?.title).toBe(
        'Put \u201cpuzzle games\u201d in your title',
      );
    });

    it('advises the clean keyword when a claim leaves the same words', () => {
      expect(
        checkOf(
          subtitleChecks(
            appStoreContext({
              title: 'Blocks',
              subtitle: 'Daily fun',
              keywords: claiming,
              placements: new Map([
                [
                  'best puzzle games',
                  [placed('subtitle', 'best puzzle games', ['policy-term'])],
                ],
                ['puzzle games', [placed('subtitle', 'puzzle games')]],
              ]),
            }),
          ),
          'subtitle-keyword',
        )?.advice?.title,
      ).toBe('Add \u201cpuzzle games\u201d to your subtitle');
    });

    it('scores the subtitle on the words it may carry', () => {
      expect(
        checkOf(
          subtitleChecks(
            appStoreContext({
              title: 'Blocks',
              subtitle: 'Puzzle games for all',
              keywords: claiming,
            }),
          ),
          'subtitle-keyword',
        )?.detail,
      ).toBe('1 of 2 priority keywords appear in the subtitle.');
    });

    const titleKeywordOf = (context: AuditContext) =>
      checkOf(titleChecks(context), 'title-keyword');

    it.each([
      ['Zen Puzzle', '100% free sudoku'],
      ['Sudoku Garden', '100% free sudoku'],
      ['Quiet Waves', 'free of charge sudoku'],
      ['Quiet Waves', 'top 40 radio'],
      ['Quiet Waves', 'best buy coupons'],
      ['Quiet Waves', 'top eleven tips'],
      ['Best Fiends', 'best fiends game'],
    ])('passes over what is left in %s of %s', (title, text) => {
      const context = appStoreContext({
        title,
        subtitle: 'Play and relax',
        keywords: [keyword(text, 'primary', 90)],
        placements: new Map([[text, [placed('subtitle', text)]]]),
      });
      const subtitle = checkOf(subtitleChecks(context), 'subtitle-keyword');

      expect(titleKeywordOf(context)).toMatchObject({
        score: null,
        advice: null,
        detail: 'None of your primary keywords can be judged in the title.',
      });
      expect(subtitle).toMatchObject({ score: null, advice: null });
    });

    it.each([
      ['Top Eleven Tips', 'top eleven tips', 'top eleven tips'],
      ['Radio: Top 40 Hits', 'top 40 hits', 'top 40 hits'],
      ['Best Fiends', 'best fiends free', 'best fiends'],
      ['Sudoku Garden', 'sudoku garden free', 'sudoku garden'],
      ['Blocks: Puzzle Games', 'best puzzle games', 'puzzle games'],
      ['Sudoku', 'sudoku free', 'sudoku'],
      ['8 Ball Pool', 'free 8 ball pool', '8 ball pool'],
      ['2048', '2048 free', '2048'],
      ['Free VPN', 'vpn free', 'vpn'],
      ['Unlimited VPN', 'unlimited free vpn', 'unlimited vpn'],
      ['Sudoku', 'sudoku best', 'sudoku'],
    ])('counts in the title %s for %s the words %s', (title, text, counted) => {
      expect(
        titleKeywordOf(
          appStoreContext({ title, keywords: [keyword(text, 'primary', 90)] }),
        ),
      ).toMatchObject({
        score: 10,
        detail: `The title contains \u201c${counted}\u201d, a primary keyword.`,
      });
    });

    const subtitleKeywordOf = (
      title: string,
      subtitle: string,
      texts: string[],
    ) =>
      checkOf(
        subtitleChecks(
          appStoreContext({
            title,
            subtitle,
            keywords: texts.map((text, index) =>
              keyword(text, 'primary', 90 - index),
            ),
          }),
        ),
        'subtitle-keyword',
      );

    it.each([
      ['Sudoku and crossword', ['sudoku free', 'crossword'], 10, '2 of 2'],
      ['Sudoku for calm minds', ['sudoku free', 'crossword'], 6, '1 of 2'],
      ['Sudoku for calm minds', ['sudoku free'], 6, '1 of 1'],
      ['Top 40 radio, always on', ['top 40 radio'], 6, '1 of 1'],
      ['The 40 radio hits', ['top 40 radio'], 6, '1 of 1'],
      ['Best puzzle games', ['best puzzle games', 'puzzle games'], 6, '1 of 1'],
    ])(
      'counts in the subtitle %s of %j what a claim leaves',
      (subtitle, texts, score, share) => {
        expect(subtitleKeywordOf('Zen Garden', subtitle, texts)).toMatchObject({
          score,
          detail: `${share} priority keywords appear in the subtitle.`,
        });
      },
    );

    it('gives the subtitle no credit for a claim keyword the title covers', () => {
      expect(
        subtitleKeywordOf('Sudoku', 'Free sudoku and more', [
          'free sudoku',
          'sudoku free',
          'crossword',
        ]),
      ).toMatchObject({
        score: 0,
        detail: '0 of 1 priority keywords appear in the subtitle.',
      });
    });

    it('never counts in the title a claim keyword only the subtitle holds', () => {
      expect(
        titleKeywordOf(
          appStoreContext({
            title: 'Zen Garden',
            subtitle: 'Sudoku for calm minds',
            keywords: [keyword('sudoku free', 'primary', 90)],
          }),
        ),
      ).toMatchObject({ score: null, advice: null });
    });

    it.each(['top 40 radio', 'sudoku free'])(
      'asks for no scoring when the only keyword is %s and it is scored',
      (text) => {
        const context = appStoreContext({
          title: 'Zen Garden',
          subtitle: 'Calm nights',
          keywords: [keyword(text, 'primary', 90)],
        });

        expect(titleKeywordOf(context)).toMatchObject({
          score: null,
          unlock: null,
        });
        expect(
          checkOf(subtitleChecks(context), 'subtitle-keyword'),
        ).toMatchObject({
          score: null,
          unlock: null,
          detail:
            'None of your priority keywords outside the title can be judged in the subtitle.',
        });
      },
    );

    it('asks for scoring when no keyword is a priority', () => {
      const context = appStoreContext({
        title: 'Zen Garden',
        subtitle: 'Calm nights',
        keywords: [],
      });

      expect(titleKeywordOf(context)?.unlock?.kind).toBe('keywords');
      expect(
        checkOf(subtitleChecks(context), 'subtitle-keyword'),
      ).toMatchObject({
        unlock: { kind: 'keywords' },
        detail: 'No priority keywords outside the title to look for.',
      });
    });

    it('says the title holds every priority keyword without asking for scoring', () => {
      expect(
        subtitleKeywordOf('Sudoku', 'Calm nights', ['sudoku free', 'sudoku']),
      ).toMatchObject({
        score: null,
        unlock: null,
        detail: 'No priority keywords outside the title to look for.',
      });
    });

    it('never asks for another keyword when the title holds what a claim leaves', () => {
      expect(
        titleKeywordOf(
          appStoreContext({
            title: 'Sudoku',
            keywords: [
              keyword('sudoku free', 'primary', 90),
              keyword('brain games', 'primary', 80),
            ],
          }),
        ),
      ).toMatchObject({ score: 10, advice: null });
    });

    it.each([
      ['Flow: Puzzle Games Free', 'puzzle games free', 'puzzle games'],
      ['Free VPN', 'free vpn', 'vpn'],
      ['Puzzle Games Free Edition', 'puzzle games free', 'puzzle games'],
    ])(
      'counts for a paid app named %s for %s the words %s',
      (title, text, counted) => {
        const context = appStoreContext({
          title,
          paid: true,
          keywords: [keyword(text, 'primary', 90)],
        });

        expect(titleKeywordOf(context)).toMatchObject({
          score: 10,
          detail: `The title contains \u201c${counted}\u201d, a primary keyword.`,
          advice: null,
        });
      },
    );

    it('judges the title by the next keyword when a claim leaves no phrase', () => {
      const keywords = [
        keyword('100% free sudoku', 'primary', 90),
        keyword('sudoku', 'primary', 80),
      ];

      expect(
        titleKeywordOf(appStoreContext({ title: 'Sudoku Garden', keywords }))
          ?.score,
      ).toBe(10);
      expect(
        titleKeywordOf(appStoreContext({ title: 'Quiet Waves', keywords }))
          ?.advice?.title,
      ).toBe('Put \u201csudoku\u201d in your title');
    });

    it('reads the small words of the language of the listing', () => {
      const adviceFor = (text: string) =>
        titleKeywordOf(
          appStoreContext({
            title: 'Zen',
            languages: ['es'],
            keywords: [keyword(text, 'primary', 90)],
          }),
        )?.advice?.title;

      expect(adviceFor('top de juegos')).toBeUndefined();
      expect(adviceFor('top juegos de cartas')).toBe(
        'Put \u201cjuegos de cartas\u201d in your title',
      );
    });

    it('never advises the claim a Google Play title opens with', () => {
      const checkFor = (text: string) =>
        titleKeywordOf(
          playContext({
            title: 'Free VPN: Fast Proxy',
            keywords: [keyword(text, 'primary', 90)],
          }),
        );

      expect(checkFor('free vpn')?.score).toBe(10);
      expect(checkFor('free vpn proxy')).toMatchObject({
        score: null,
        advice: null,
      });
    });

    it('says that nothing is tracked only when nothing is', () => {
      expect(titleKeywordOf(appStoreContext({ title: 'Zen' }))?.detail).toBe(
        'No primary keywords tracked to match.',
      );
    });

    it('still counts a claim the short description carries', () => {
      expect(
        checkOf(
          shortDescriptionChecks(
            playContext({
              title: 'Blocks',
              summary: 'Free puzzles and the best puzzle games',
              keywords: claiming,
            }),
          ),
          'short-description-keyword',
        )?.detail,
      ).toBe('3 of 3 priority keywords appear in the short description.');
    });
  });

  it('never calls a function word of the listing a repeated title word', () => {
    const policyOf = (languages: string[]) =>
      checkOf(
        titleChecks(
          appStoreContext({ title: 'Juego de cartas de mesa', languages }),
        ),
        'title-policy',
      )?.score;

    expect(policyOf([])).toBeLessThan(10);
    expect(policyOf(['es'])).toBe(10);
  });

  it('names words apart when they are no phrase without a joining word', () => {
    const drawing = [keyword('how to draw', 'primary', 80)];
    const placementsIn = (field: 'subtitle' | 'shortDescription') =>
      new Map([['how to draw', [placed(field, 'how draw')]]]);
    const subtitle = checkOf(
      subtitleChecks(
        appStoreContext({
          title: 'Sketchbook',
          subtitle: 'Easy lessons',
          keywords: drawing,
          placements: placementsIn('subtitle'),
        }),
      ),
      'subtitle-keyword',
    )?.advice;
    const summary = checkOf(
      shortDescriptionChecks(
        playContext({
          summary: 'Easy lessons',
          keywords: drawing,
          placements: placementsIn('shortDescription'),
        }),
      ),
      'short-description-keyword',
    )?.advice;

    expect(subtitle?.title).toBe('Add “how” and “draw” to your subtitle');
    expect(subtitle?.fix).toContain(
      'add “how” and “draw” in a phrase that makes sense.',
    );
    expect(summary?.title).toBe(
      'Add “how” and “draw” to your short description',
    );
    expect(summary?.fix).toContain('Work “how” and “draw” in naturally.');
  });

  it('subtitle advice names only the missing words', () => {
    const checks = subtitleChecks(
      appStoreContext({
        title: 'Photo Lab',
        subtitle: 'Filters and collages',
        keywords: [keyword('photo editor', 'primary', 80)],
        placements: new Map([
          [
            'photo editor',
            [placed('subtitle', 'editor'), placed('keywordField', 'editor')],
          ],
        ]),
      }),
    );

    expect(
      checks.find((item) => item.id === 'subtitle-keyword')?.advice?.title,
    ).toBe('Add \u201ceditor\u201d to your subtitle');
  });

  it('subtitle advice says which words to take out of the keyword field', () => {
    const checks = subtitleChecks(
      appStoreContext({
        title: 'Notably',
        subtitle: 'Write and plan',
        keywords: [keyword('habit tracker', 'primary', 80)],
        placements: new Map([
          [
            'habit tracker',
            [
              {
                ...placed('subtitle', 'habit tracker'),
                removes: { field: 'keywordField', words: 'habit,tracker' },
              },
            ],
          ],
        ]),
      }),
    );

    const advice = checks.find(
      (item) => item.id === 'subtitle-keyword',
    )?.advice;
    expect(advice?.title).toBe(
      'Add \u201chabit tracker\u201d to your subtitle',
    );
    expect(advice?.fix).toMatch(
      /Take \u201chabit\u201d and \u201ctracker\u201d out of your keyword field so it does not repeat the subtitle\.$/,
    );
  });

  it('subtitle advice skips a keyword the subtitle cannot take', () => {
    const checks = subtitleChecks(
      appStoreContext({
        title: 'Photo Lab',
        subtitle: 'Filters and collages',
        keywords: [
          keyword('free photo editor', 'primary', 90),
          keyword('collage maker', 'secondary', 60),
        ],
        placements: new Map([
          [
            'free photo editor',
            [placed('subtitle', 'free editor', ['contains-generic-word'])],
          ],
          ['collage maker', [placed('subtitle', 'collage maker')]],
        ]),
      }),
    );

    expect(
      checks.find((item) => item.id === 'subtitle-keyword')?.advice?.title,
    ).toBe('Add \u201ccollage maker\u201d to your subtitle');
  });

  it('subtitle advice skips a keyword the subtitle has no room for', () => {
    const checks = subtitleChecks(
      appStoreContext({
        title: 'Photo Lab',
        subtitle: 'Retouch and share your art',
        keywords: [
          keyword('film look', 'primary', 90),
          keyword('fx', 'secondary', 60),
        ],
        placements: new Map([
          [
            'film look',
            [
              {
                ...placed('subtitle', 'film look'),
                needs: 10,
                free: 4,
                room: false,
              },
            ],
          ],
          ['fx', [{ ...placed('subtitle', 'fx'), needs: 3, free: 4 }]],
        ]),
      }),
    );

    expect(
      checks.find((item) => item.id === 'subtitle-keyword')?.advice?.title,
    ).toBe('Add \u201cfx\u201d to your subtitle');
  });

  it('flags a subtitle word already indexed from the title', () => {
    const checks = subtitleChecks(
      appStoreContext({
        title: 'Geo Quiz',
        subtitle: 'Geo trivia for travellers',
        keywords: titleKeywords,
      }),
    );

    expect(
      checks.find((item) => item.id === 'subtitle-no-repetition')?.advice
        ?.title,
    ).toBe('Replace \u201cgeo\u201d in your subtitle');
  });
});

describe('keywordFieldChecks', () => {
  it('scores the Polish field App Store Connect saved as a full field', () => {
    const field =
      'geoguessr,geoguess,zgadywanka,stolice,miasto,lokalizacja,państwo,podróże,zabytki,odkrywca,kontynenty';
    const checks = keywordFieldChecks(appStoreContext({ keywordField: field }));

    expect(
      checks.find((item) => item.id === 'keyword-field-length'),
    ).toMatchObject({
      label: 'Character usage',
      score: 10,
      detail: '100 of 100 characters used.',
    });
  });

  it('fails an accented field one character over the limit', () => {
    const checks = keywordFieldChecks(
      appStoreContext({ keywordField: 'ą'.repeat(101) }),
    );

    expect(
      checks.find((item) => item.id === 'keyword-field-length'),
    ).toMatchObject({
      score: 0,
      advice: { title: 'Cut your keyword field to 100 characters' },
    });
  });

  it('flags the company name', () => {
    const checks = keywordFieldChecks(
      appStoreContext({
        keywordField: 'quiz,anthropic,map',
        facts: { developerName: 'Anthropic PBC' },
      }),
    );

    expect(
      checks.find((item) => item.id === 'keyword-field-hygiene')?.advice?.title,
    ).toBe('Remove \u201canthropic\u201d from your keyword field');
  });

  it('asks to check a word that is also the name of a competitor', () => {
    const checks = keywordFieldChecks(
      appStoreContext({
        keywordField: 'candy,crush,river',
        competitors: [competitor({ name: 'Candy Crush: Match 3' })],
      }),
    );

    const advice = checks.find(
      (item) => item.id === 'keyword-field-hygiene',
    )?.advice;

    expect(advice?.title).toBe('Check \u201ccandy\u201d in your keyword field');
    expect(advice?.fix).toContain('only as an ordinary word');
  });

  it.each([
    [89, 9.9],
    [90, 10],
    [100, 10],
    [101, 0],
  ])('scores a field of %i characters as %s', (chars, score) => {
    const checks = keywordFieldChecks(
      appStoreContext({ keywordField: 'a'.repeat(chars) }),
    );

    expect(
      checks.find((item) => item.id === 'keyword-field-length')?.score,
    ).toBe(score);
  });

  it('never suggests a keyword coverage counts as covered', () => {
    const checks = keywordFieldChecks(
      appStoreContext({
        title: 'Budget Planner',
        keywordField: 'money,savings',
        keywords: [
          keyword('budget planner', 'primary', 90, { uncovered: false }),
          keyword('expense tracker', 'secondary', 60),
        ],
      }),
    );

    const fix = checks.find((item) => item.id === 'keyword-field-length')
      ?.advice?.fix;
    expect(fix).toContain('expense tracker');
    expect(fix).not.toContain('budget planner');
  });

  it('says Apple may ignore a short keyword', () => {
    const checks = keywordFieldChecks(
      appStoreContext({ keywordField: 'tv,go,ab,habit' }),
    );

    expect(
      checks.find((item) => item.id === 'keyword-field-hygiene')?.advice?.fix,
    ).toContain('Apple may ignore keywords of two characters or fewer.');
  });

  it('waits for a saved keyword field', () => {
    expect(
      keywordFieldChecks(appStoreContext()).map((item) => item.id),
    ).toEqual(['keyword-field-saved']);
  });
});

describe('Google Play description keywords', () => {
  const top = keyword('geo quiz', 'primary', 90);

  const frequency = (description: string) =>
    descriptionChecks(playContext({ description, keywords: [top] })).find(
      (item) => item.id === 'description-keyword-frequency',
    )?.score;

  it.each([
    [1, '1 time'],
    [2, '2 times'],
  ])('counts %i mentions as %s', (mentions, counted) => {
    const check = descriptionChecks(
      playContext({
        description: Array(mentions).fill('Geo quiz.').join(' '),
        keywords: [top],
      }),
    ).find((item) => item.id === 'description-keyword-frequency');

    expect(check?.detail).toBe(
      `\u201cgeo quiz\u201d appears ${counted} in the description.`,
    );
  });

  it('asks for more than 1 mention without calling it 1 times', () => {
    const check = descriptionChecks(
      playContext({ description: 'Geo quiz.', keywords: [top] }),
    ).find((item) => item.id === 'description-keyword-frequency');

    expect(check?.advice?.fix).toBe(
      'It appears 1 time in the full description.',
    );
  });

  const aboveFold = (description: string) =>
    descriptionChecks(playContext({ description, keywords: [top] })).find(
      (item) => item.id === 'description-above-fold',
    )?.score;

  it.each([
    [0, 0],
    [1, 4],
    [2, 7],
    [3, 10],
    [6, 10],
    [7, 7],
    [9, 7],
    [10, 3],
  ])(
    'scores %i mentions of the top primary keyword as %i',
    (mentions, score) => {
      const description =
        Array.from({ length: mentions }, () => 'Play the geo quiz.').join(
          '\n',
        ) || 'Travel the world.';

      expect(frequency(description)).toBe(score);
    },
  );

  it('does not count a keyword inside a longer word', () => {
    expect(countPhrase('The geo quizzes are fun', 'geo quiz')).toBe(0);
  });

  it('counts adjacent mentions of a keyword', () => {
    expect(countPhrase('diet, diet. diet! diet', 'diet')).toBe(4);
    expect(countPhrase('diet plan diet plan', 'diet plan')).toBe(2);
    expect(frequency(Array(12).fill('geo quiz').join(', '))).toBe(3);
  });

  it('counts overlapping repeats of a phrase once per mention', () => {
    expect(countPhrase('diet diet diet', 'diet diet')).toBe(1);
    expect(countPhrase('diet diet diet diet', 'diet diet')).toBe(2);
  });

  it('passes a keyword that ends at character 167 and fails one that starts at 168', () => {
    const ending = `${'a'.repeat(158)} geo quiz more text`;
    const starting = `${'a'.repeat(167)} geo quiz`;

    expect(ending.indexOf('geo quiz') + 'geo quiz'.length).toBe(167);
    expect(aboveFold(ending)).toBe(10);
    expect(aboveFold(starting)).toBe(0);
  });

  it('never tells a paid app to call itself free', () => {
    const description = 'Scan any code in a second.';
    const keywords = [
      keyword('free qr scanner', 'primary', 90),
      keyword('qr generator', 'primary', 80),
    ];
    const advised = (paid: boolean) =>
      JSON.stringify(
        descriptionChecks(playContext({ description, keywords, paid })).map(
          (item) => item.advice,
        ),
      );

    expect(advised(false)).toContain('free qr scanner');
    expect(advised(true)).not.toContain('free qr scanner');
    expect(advised(true)).toContain('qr generator');
  });

  it('never tells an app to promise no ads the store page does not confirm', () => {
    const description = 'Train your brain with a new challenge every day.';
    const keywords = [
      keyword('free sudoku no ads', 'primary', 90),
      keyword('sudoku offline', 'primary', 80),
    ];
    const advised = (adFree: boolean) =>
      JSON.stringify(
        descriptionChecks(playContext({ description, keywords, adFree })).map(
          (item) => item.advice,
        ),
      );

    expect(advised(true)).toContain('no ads');
    expect(advised(false)).not.toContain('no ads');
    expect(advised(false)).toContain('sudoku offline');
  });

  it('keeps the App Store description on its four conversion checks', () => {
    const ids = descriptionChecks(
      appStoreContext({ description: 'Build better habits.' }),
    ).map((item) => [item.id, item.weight]);

    expect(ids).toEqual([
      ['description-hook', 2],
      ['description-cta', 1],
      ['description-social-proof', 1],
      ['description-formatting', 1],
    ]);
  });

  it('waits for priority keywords on Google Play and still scores the conversion checks', () => {
    const checks = descriptionChecks(
      playContext({ description: 'Travel the world.\n- Loved by users.' }),
    );
    const byId = new Map(checks.map((item) => [item.id, item]));

    expect(byId.get('description-keyword-coverage')).toMatchObject({
      score: null,
      unlock: { kind: 'keywords' },
    });
    expect(byId.get('description-hook')?.score).not.toBeNull();
    expect(byId.get('description-hook')?.weight).toBe(1);
  });

  it.each([
    [['geo quiz', 'map game', 'world atlas', 'trivia night', 'flag quiz'], 10],
    [
      [
        'geo quiz',
        'map game',
        'world atlas',
        'flag quiz',
        'capital cities',
        'border game',
      ],
      7,
    ],
  ])('scores keyword coverage from the share present', (texts, score) => {
    const keywords = texts.map((text, index) =>
      keyword(text, 'primary', 90 - index),
    );
    const description =
      'A geo quiz, a map game, a world atlas and trivia night in one app.';

    expect(
      descriptionChecks(playContext({ description, keywords })).find(
        (item) => item.id === 'description-keyword-coverage',
      )?.score,
    ).toBe(score);
  });
});

describe('character counts outside the bmp', () => {
  const detailOf = (checks: { id: string; detail: string }[], id: string) =>
    checks.find((item) => item.id === id)?.detail;

  it('counts a title once per character', () => {
    const checks = titleChecks(
      appStoreContext({ title: '𠮷'.repeat(20), keywords: titleKeywords }),
    );

    expect(detailOf(checks, 'title-length')).toBe('20 of 30 characters used.');
  });

  it('counts a subtitle once per character', () => {
    const checks = subtitleChecks(
      appStoreContext({
        title: 'Where Am I?',
        subtitle: '𠮷'.repeat(20),
        keywords: titleKeywords,
      }),
    );

    expect(detailOf(checks, 'subtitle-length')).toBe(
      '20 of 30 characters used.',
    );
  });

  it('counts a short description once per character', () => {
    const checks = shortDescriptionChecks(
      playContext({ summary: '𠮷'.repeat(70), keywords: priority }),
    );

    expect(detailOf(checks, 'short-description-length')).toBe(
      '70 of 80 characters used.',
    );
  });

  it('fits an uncovered keyword into the unused title by characters', () => {
    const checks = titleChecks(
      appStoreContext({
        title: '𠮷'.repeat(10),
        keywords: [
          keyword('𠮷'.repeat(10), 'primary', 90, { uncovered: false }),
          keyword('𪚥'.repeat(10), 'secondary', 80),
        ],
      }),
    );

    expect(checks.find((item) => item.id === 'title-length')?.advice?.fix).toBe(
      `Add “${'𪚥'.repeat(10)}” (10 characters), your best uncovered keyword that still fits.`,
    );
  });
});

describe('advice that adds a keyword to the listing', () => {
  const BRAND = 'geoguesser';
  const rival = (keywordClass: 'competitorBrand' | 'generic') => [
    keyword(BRAND, 'primary', 95, { keywordClass }),
    keyword('geo quiz', 'primary', 80),
    keyword('map game', 'secondary', 60),
  ];
  const adviceOf = (keywords: ReturnType<typeof rival>) =>
    JSON.stringify(
      [
        ...titleChecks(
          appStoreContext({
            title: 'Where Am I?',
            subtitle: 'Trivia',
            keywords,
          }),
        ),
        ...subtitleChecks(
          appStoreContext({
            title: 'Where Am I?',
            subtitle: 'Trivia',
            keywords,
          }),
        ),
        ...keywordFieldChecks(
          appStoreContext({
            title: 'Where Am I?',
            keywordField: 'atlas',
            keywords,
          }),
        ),
        ...shortDescriptionChecks(
          playContext({ title: 'Where Am I?', summary: 'Trivia', keywords }),
        ),
        ...descriptionChecks(
          playContext({
            title: 'Where Am I?',
            description: 'Trivia',
            keywords,
          }),
        ),
      ].map((item) => item.advice),
    );

  it('never proposes a competitor brand, even as the strongest primary keyword', () => {
    const advice = adviceOf(rival('competitorBrand'));

    expect(advice).not.toContain(BRAND);
    expect(advice).toContain('Put \u201cgeo quiz\u201d in your title');
  });

  it.each([
    ['a possible brand', BRAND, { possibleBrand: true }],
    ['a price word', 'quiz gratuit', {}],
  ])('never proposes %s', (_, text, overrides) => {
    const advice = adviceOf([
      keyword(text, 'primary', 95, overrides),
      keyword('geo quiz', 'primary', 80),
    ]);

    expect(advice).not.toContain(text);
    expect(advice).toContain('Put \u201cgeo quiz\u201d in your title');
  });

  it('proposes the keyword again once the owner calls it generic', () => {
    expect(adviceOf(rival('generic'))).toContain(
      `Put \u201c${BRAND}\u201d in your title`,
    );
  });
});

describe('subtitle repetition in the language of the listing', () => {
  it('never tells a Portuguese listing to replace a filler word', () => {
    const repetition = (languages: string[]) =>
      subtitleChecks(
        appStoreContext({
          title: 'Treino em Casa',
          subtitle: 'Fique em forma sem academia',
          languages,
        }),
      ).find((item) => item.id === 'subtitle-no-repetition');

    expect(repetition(['pt'])).toMatchObject({ status: 'pass', advice: null });
    expect(repetition([])?.advice?.title).toContain('em');
  });
});

describe('the opening of a description', () => {
  const hookOf = (description: string) =>
    descriptionChecks(appStoreContext({ description })).find(
      ({ id }) => id === 'description-hook',
    );

  it.each([
    ['Plan your day visually', 10],
    ["The world's #1 baby app! Understand your baby", 10],
    ['Pent.no finds the best weather near you', 10],
    ['Dr. Panda opens a restaurant', 10],
    ['【内容，非常全面】', 10],
    ['최고의 타로', 10],
    ['Strava\nTrack your runs with friends', 6],
    ['Features:\n- Widgets', 6],
    ['\n\nHi players,\nchess is here', 6],
    ['Welcome to Word Cookies', 3],
  ])('scores "%s" as %i', (description, score) => {
    expect(hookOf(description)?.score).toBe(score);
  });

  it('quotes the whole first line and never cuts a site name', () => {
    expect(hookOf('MyTransport.SG shows every bus.\nMore')?.detail).toBe(
      'The description opens with “MyTransport.SG shows every bus”.',
    );
  });

  it('cuts a long opening between characters', () => {
    const hook = hookOf(
      `Welcome to ${'a'.repeat(48)}😀 ${'word '.repeat(100)}`,
    );

    expect(hook?.advice?.fix).toContain(`Welcome to ${'a'.repeat(48)}😀”`);
    expect(hook?.detail.endsWith('…”.')).toBe(true);
  });
});

describe('a description that is not in English', () => {
  const idsOf = (description: string) =>
    [appStoreContext, playContext].map((contextOf) =>
      descriptionChecks(contextOf({ description })).map(({ id }) => id),
    );

  it('leaves out the two checks that only read English', () => {
    for (const ids of idsOf('全世界8億人が使う写真加工アプリ。')) {
      expect(ids).toContain('description-hook');
      expect(ids).toContain('description-formatting');
      expect(ids).not.toContain('description-cta');
      expect(ids).not.toContain('description-social-proof');
    }
  });

  it('keeps every check while there is no description', () => {
    for (const ids of idsOf('')) {
      expect(ids).toContain('description-cta');
      expect(ids).toContain('description-social-proof');
    }
  });
});
