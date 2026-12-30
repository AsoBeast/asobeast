import { describe, expect, it } from 'vitest';

import {
  lintDescription,
  lintKeywordField,
  lintShortDescription,
  lintSubtitle,
  lintTitle,
  LintContext,
  LintIssue,
} from './lint';
import { tokenize } from '../text';

const rules = (issues: LintIssue[]): string[] =>
  issues.map((issue) => issue.rule);

describe('lintTitle', () => {
  it('flags over-limit', () => {
    expect(rules(lintTitle('a'.repeat(31)))).toContain('over-limit');
    expect(rules(lintTitle('Habit Tracker & Daily Goals'))).not.toContain(
      'over-limit',
    );
  });

  it('flags under-utilized', () => {
    expect(rules(lintTitle('Notes'))).toContain('under-utilized');
    expect(rules(lintTitle('Habit Tracker Daily Goals'))).not.toContain(
      'under-utilized',
    );
  });

  it('flags special-characters', () => {
    expect(rules(lintTitle('Habit Tracker™'))).toContain('special-characters');
    expect(rules(lintTitle('Habit Tracker Pro'))).not.toContain(
      'special-characters',
    );
  });

  it('flags keyword-stuffing', () => {
    expect(rules(lintTitle('Habit Habit Tracker'))).toContain(
      'keyword-stuffing',
    );
    expect(rules(lintTitle('Habit Goal Tracker'))).not.toContain(
      'keyword-stuffing',
    );
  });

  it('counts a character outside the bmp once against the limit', () => {
    expect(rules(lintTitle('𠮷'.repeat(30)))).not.toContain('over-limit');
    expect(rules(lintTitle('𠮷'.repeat(31)))).toContain('over-limit');
  });
});

describe('lintSubtitle', () => {
  it('flags repeats-title-word', () => {
    const ctx = { titleWords: ['habit', 'tracker'] };
    expect(rules(lintSubtitle('Daily Habit Streaks', ctx))).toContain(
      'repeats-title-word',
    );
    expect(rules(lintSubtitle('Daily Streak Counter', ctx))).not.toContain(
      'repeats-title-word',
    );
    expect(
      lintSubtitle('Daily Habit Streaks', ctx).find(
        (issue) => issue.rule === 'repeats-title-word',
      )?.severity,
    ).toBe('error');
  });
});

describe('lintShortDescription', () => {
  const ctx = {
    titleWords: ['habit', 'tracker'],
    trackedKeywords: ['daily streaks', 'water'],
  };

  it('returns no issues for an empty short description', () => {
    expect(lintShortDescription('')).toEqual([]);
  });

  it('flags over-limit', () => {
    expect(rules(lintShortDescription('a'.repeat(81)))).toContain('over-limit');
  });

  it('flags repeats-title-word', () => {
    expect(
      rules(
        lintShortDescription('Build a habit today with daily streaks', ctx),
      ),
    ).toContain('repeats-title-word');
  });

  it('warns rather than errors when a play short description repeats title words', () => {
    const issues = lintShortDescription(
      'Zakupy online, płatności, dostawa i zwroty w jednej aplikacji',
      { titleWords: ['allegro', 'zakupy', 'online'] },
    ).filter((issue) => issue.rule === 'repeats-title-word');

    expect(
      issues.map((issue) => [issue.offendingText, issue.severity]),
    ).toEqual([
      ['zakupy', 'warn'],
      ['online', 'warn'],
    ]);
  });

  it('flags no-tracked-keyword when none appear', () => {
    expect(
      rules(lintShortDescription('Reach your goals every single morning', ctx)),
    ).toContain('no-tracked-keyword');
    expect(
      rules(lintShortDescription('Build daily streaks and log water', ctx)),
    ).not.toContain('no-tracked-keyword');
  });

  it('is healthy when well utilized with a tracked keyword and no title repeat', () => {
    expect(
      rules(
        lintShortDescription(
          'Log water and build daily streaks to reach your goals faster now',
          ctx,
        ),
      ),
    ).toEqual([]);
  });

  it('exempts title words inside a covered tracked phrase while still warning on stray repeats', () => {
    const overlapCtx = {
      titleWords: ['habit', 'tracker', 'daily'],
      trackedKeywords: ['habit tracker'],
    };

    expect(
      rules(
        lintShortDescription(
          'Habit tracker utility for organizing routines and personal goals.',
          overlapCtx,
        ),
      ),
    ).toEqual([]);

    expect(
      rules(
        lintShortDescription(
          'Fast utility for organizing routines, reminders and personal goals.',
          overlapCtx,
        ),
      ),
    ).toEqual(['no-tracked-keyword']);

    const strayIssues = lintShortDescription(
      'Habit tracker utility for organizing daily routines and goals.',
      overlapCtx,
    );
    expect(
      strayIssues.map((issue) => [
        issue.rule,
        issue.severity,
        issue.offendingText,
      ]),
    ).toEqual([['repeats-title-word', 'warn', 'daily']]);

    const mixedIssues = lintShortDescription(
      'Habit tracker utility for organizing habit routines and personal goals.',
      overlapCtx,
    ).filter((issue) => issue.rule === 'repeats-title-word');
    expect(
      mixedIssues.map((issue) => [
        issue.rule,
        issue.severity,
        issue.offendingText,
      ]),
    ).toEqual([['repeats-title-word', 'warn', 'habit']]);
  });

  it('still warns on a single tracked brand word that appears in the title', () => {
    const brandCtx = {
      titleWords: ['habitica', 'habit', 'tracker'],
      trackedKeywords: ['habitica', 'habit tracker'],
    };

    const issues = lintShortDescription(
      'Habitica helps you build daily routines, milestones and personal goals.',
      brandCtx,
    );
    expect(
      issues.map((issue) => [issue.rule, issue.severity, issue.offendingText]),
    ).toEqual([['repeats-title-word', 'warn', 'habitica']]);
  });
});

describe('store policy terms', () => {
  it.each([
    'Best Habit Tracker',
    'Habit Tracker #1',
    'Top Habits',
    'Free Habit App',
    'New Habit Coach',
    'Habit Sale',
  ])('flags "%s" on Google Play', (title) => {
    expect(rules(lintTitle(title, 30, 'GOOGLE_PLAY'))).toContain('policy-term');
  });

  it.each(['Bestie Chat', 'Topaz Wallet', 'Freedom Journal', 'Newsroom'])(
    'does not flag "%s", where the term is only part of a word',
    (title) => {
      expect(rules(lintTitle(title, 30, 'GOOGLE_PLAY'))).not.toContain(
        'policy-term',
      );
    },
  );

  it('reads no policy term in a Google Play title that is the name of the app', () => {
    expect(
      rules(
        lintTitle('Free Fire', 30, 'GOOGLE_PLAY', {
          ownNames: ['Garena', 'com', 'dts', 'freefireth'],
        }),
      ),
    ).not.toContain('policy-term');
    expect(
      lintTitle('Free Fire', 30, 'GOOGLE_PLAY').filter(
        (issue) => issue.rule === 'policy-term',
      ),
    ).toEqual([
      expect.objectContaining({ severity: 'error', offendingText: 'free' }),
    ]);
    expect(
      rules(
        lintTitle('Best Habit Tracker', 30, 'GOOGLE_PLAY', {
          ownNames: ['com', 'habit'],
        }),
      ),
    ).toContain('policy-term');
  });

  it('flags emoji in a Google Play title', () => {
    expect(rules(lintTitle('Habit Tracker 🎯', 30, 'GOOGLE_PLAY'))).toContain(
      'emoji',
    );
  });

  it.each(['™', '®', '©'])('does not report %s as an emoji', (symbol) => {
    expect(
      rules(lintTitle(`Habit Tracker${symbol}`, 30, 'GOOGLE_PLAY')),
    ).not.toContain('emoji');
  });

  it('keeps App Store titles on the existing rules', () => {
    expect(
      rules(lintTitle('Best Habit Tracker', 30, 'APP_STORE')),
    ).not.toContain('policy-term');
    expect(rules(lintTitle('Best Habit Tracker'))).toEqual(
      rules(lintTitle('Best Habit Tracker', 30, 'APP_STORE')),
    );
  });

  it.each([
    'Download now and build habits',
    'The #1 habit tracker',
    'Install now for streaks',
    'The best way to build habits',
  ])('flags "%s" as a short description', (text) => {
    expect(rules(lintShortDescription(text, {}, 80))).toContain('policy-term');
  });

  const policySeverity = (issues: LintIssue[]) =>
    issues.find((issue) => issue.rule === 'policy-term')?.severity;

  it.each([
    ['Best Habit Tracker', 'error'],
    ['Habit Tracker #1', 'error'],
    ['Top Habits', 'error'],
    ['Free Habit App', 'error'],
    ['New Habit Coach', 'warn'],
    ['Habit Sale', 'warn'],
    ['Zillow: Homes for Sale & Rent', 'warn'],
    ['Top Gear: Car Magazine', 'warn'],
  ])('rates "%s" on Google Play as %s', (title, severity) => {
    expect(policySeverity(lintTitle(title, 30, 'GOOGLE_PLAY'))).toBe(severity);
  });

  it.each([
    ['Download now and build habits', 'error'],
    ['The #1 habit tracker', 'error'],
    ['Install now for streaks', 'error'],
    ['The best way to build habits', 'warn'],
    ['Find homes for sale and rent near you', 'warn'],
    ['Notes 50% off sale', 'error'],
  ])('rates the short description "%s" as %s', (text, severity) => {
    expect(policySeverity(lintShortDescription(text, {}, 80))).toBe(severity);
  });

  it('words a warning as advice and keeps the term as the offending text', () => {
    expect(
      lintShortDescription(
        'Find homes for sale and rent near you',
        {},
        80,
      ).find((issue) => issue.rule === 'policy-term'),
    ).toEqual({
      rule: 'policy-term',
      severity: 'warn',
      message:
        '"sale" may read as a claim on Google Play; keep it out of a sentence that sells.',
      offendingText: 'sale',
    });
  });
});

describe('lintKeywordField', () => {
  const base = { titleWords: ['habit'], subtitleWords: ['streak'] };

  it('flags repeats-title-word and repeats-subtitle-word', () => {
    const r = rules(lintKeywordField('habit,streak,water', base));
    expect(r).toContain('repeats-title-word');
    expect(r).toContain('repeats-subtitle-word');
    expect(rules(lintKeywordField('water,sleep,mood', base))).not.toContain(
      'repeats-title-word',
    );
    expect(
      lintKeywordField('habit,streak,water', base).find(
        (issue) => issue.rule === 'repeats-title-word',
      )?.severity,
    ).toBe('error');
  });

  it('flags space-after-comma', () => {
    expect(rules(lintKeywordField('water, sleep'))).toContain(
      'space-after-comma',
    );
    expect(rules(lintKeywordField('water,sleep'))).not.toContain(
      'space-after-comma',
    );
  });

  it('reads other commas as the plain one', () => {
    const issues = lintKeywordField('ab، صورة');

    expect(rules(issues)).toContain('space-after-comma');
    expect(
      issues.find((issue) => issue.rule === 'short-keyword')?.offendingText,
    ).toBe('ab');
  });

  it('flags plural-form when the singular stem is present', () => {
    expect(rules(lintKeywordField('goal,goals,water'))).toContain(
      'plural-form',
    );
    expect(rules(lintKeywordField('goals,water,sleep'))).not.toContain(
      'plural-form',
    );
  });

  it('never flags news beside new', () => {
    expect(rules(lintKeywordField('new,news,games'))).not.toContain(
      'plural-form',
    );
  });

  it('never flags analytics beside analytic', () => {
    expect(rules(lintKeywordField('analytic,analytics'))).not.toContain(
      'plural-form',
    );
  });

  it('never flags a word ending in ss', () => {
    expect(rules(lintKeywordField('glas,glass'))).not.toContain('plural-form');
    expect(
      rules(lintKeywordField('boss,water', { titleWords: ['bos'] })),
    ).not.toContain('plural-form');
  });

  it('still flags a plural whose singular is in the title', () => {
    expect(
      rules(lintKeywordField('goals,water', { titleWords: ['goal'] })),
    ).toContain('plural-form');
  });

  it('flags contains-generic-word', () => {
    expect(rules(lintKeywordField('app,tracker'))).toContain(
      'contains-generic-word',
    );
    expect(rules(lintKeywordField('tracker,planner'))).not.toContain(
      'contains-generic-word',
    );
  });

  it('flags contains-own-brand', () => {
    const ctx = { brandTokens: ['acme'] };
    expect(rules(lintKeywordField('acme,tracker', ctx))).toContain(
      'contains-own-brand',
    );
    expect(rules(lintKeywordField('water,tracker', ctx))).not.toContain(
      'contains-own-brand',
    );
  });

  it('flags contains-competitor-brand', () => {
    const ctx = { competitorNames: ['Duolingo'] };
    expect(rules(lintKeywordField('duolingo,learn', ctx))).toContain(
      'contains-competitor-brand',
    );
    expect(rules(lintKeywordField('spanish,learn', ctx))).not.toContain(
      'contains-competitor-brand',
    );
  });

  const competitorBrands = (field: string, context: LintContext) =>
    lintKeywordField(field, context)
      .filter((issue) => issue.rule === 'contains-competitor-brand')
      .map((issue) => issue.offendingText);

  it('flags only the brand among category words in competitor titles', () => {
    const context: LintContext = {
      titleWords: tokenize('Where Am I? GeoGuess Map Quiz'),
      subtitleWords: tokenize('World Geography Trivia Game'),
      competitorNames: [
        'Location Guesser: GeoGuesser',
        'Guess the Spot - GeoGuess Game',
        'GeoGuessr',
      ],
      trackedKeywords: ['guess', 'location', 'guesser', 'location guesser'],
    };
    expect(
      competitorBrands('guess,location,guesser,geoguessr', context),
    ).toEqual(['geoguessr']);
  });

  it('treats a word two competitor titles share as category vocabulary', () => {
    const context: LintContext = {
      competitorNames: [
        'Location Guesser: GeoGuesser',
        'Place Guesser: GeoGuess Game',
        'Seterra Geography (full)',
        'GeoGuessr',
      ],
    };
    expect(
      competitorBrands('guesser,location,seterra,geoguessr', context),
    ).toEqual(['geoguessr']);
  });

  it('never calls an ordinary word of a competitor title a brand', () => {
    const context: LintContext = {
      competitorNames: ['Geo Guess: Location Quiz', 'Budget Planner Pro'],
    };
    expect(
      competitorBrands('guess,location,quiz,budget,planner', context),
    ).toEqual([]);
  });

  it('flags a name of several words only when the field holds all of it', () => {
    const context: LintContext = {
      competitorNames: ['Candy Crush Saga: Match 3'],
    };
    expect(competitorBrands('candy,puzzle,match', context)).toEqual([]);
    expect(competitorBrands('candy,crush,saga', context)).toEqual([
      'candy',
      'crush',
      'saga',
    ]);
  });

  it('never flags a competitor title that tells no name apart from its description', () => {
    expect(
      competitorBrands('loop,ring,timer', {
        competitorNames: ['Loop Ring Timer'],
      }),
    ).toEqual([]);
    expect(
      competitorBrands('loop,ring,timer', {
        competitorNames: ['Loop Ring: Timer'],
      }),
    ).toEqual(['loop', 'ring']);
  });

  it('never flags a name that shares a word with another competitor title', () => {
    const context: LintContext = {
      competitorNames: ['Photo Collage: Grid Maker', 'Pic Collage - Layouts'],
    };
    expect(competitorBrands('photo,collage,pic', context)).toEqual([]);
  });

  it('warns about a competitor name instead of calling it an error', () => {
    const [issue] = lintKeywordField('forest,water,sleep,mood', {
      competitorNames: ['Forest: Focus Timer'],
    }).filter(({ rule }) => rule === 'contains-competitor-brand');
    expect(issue).toEqual({
      rule: 'contains-competitor-brand',
      severity: 'warn',
      message:
        '"forest" is in the name of a competitor app. Apple does not allow other apps\' names, so keep it only as an ordinary word.',
      offendingText: 'forest',
    });
  });

  it('never calls an own title word, a generic word or a stopword a competitor brand', () => {
    const context: LintContext = {
      titleWords: ['map'],
      subtitleWords: ['quiz'],
      competitorNames: ['Map Quiz Free App', 'Guess the Spot'],
    };
    expect(competitorBrands('map,quiz,free,app,the,spot', context)).toEqual([]);
  });

  it('never calls a word of a tracked phrase a competitor brand', () => {
    const context: LintContext = {
      competitorNames: ['Habit Pro', 'Streaks'],
      trackedKeywords: ['habit tracker'],
    };
    expect(competitorBrands('habit,tracker,streaks', context)).toEqual([
      'streaks',
    ]);
  });

  it.each([
    [
      'English (U.K.)',
      'guesser,guess,geoguesser,geoguessr,location,country,city,explorer,travel,learn,geo,challenge,flag',
    ],
    [
      'French',
      'guesser,geoguesser,guess,geography,géographie,capitales,country,geo,world,deviner,villes,voyage,lieu',
    ],
    [
      'German',
      'guesser,guess,geoguesser,geo,challenge,country,world,ratespiel,länder,hauptstädte,geografie,raten',
    ],
    [
      'Polish',
      'geoguessr,geoguess,zgadywanka,stolice,miasto,lokalizacja,państwo,podróże,zabytki,odkrywca,kontynenty',
    ],
    [
      'Turkish',
      'trivia,guess,country,geoguessr,geo,harita,dünya,ülke,şehir,tahmin,başkent,konum,seyahat,kaşif,bilgi',
    ],
  ])('accepts the %s field App Store Connect saved', (_language, field) => {
    expect(field.length).toBeLessThanOrEqual(100);
    expect(rules(lintKeywordField(field))).not.toContain('over-limit');
  });

  it('accepts an accented field of exactly 100 characters and refuses 101', () => {
    expect(rules(lintKeywordField('ą'.repeat(100)))).not.toContain(
      'over-limit',
    );
    expect(lintKeywordField('ą'.repeat(101))).toContainEqual(
      expect.objectContaining({
        rule: 'over-limit',
        message: 'Exceeds the 100 character limit (101).',
      }),
    );
  });

  it('flags keywords of two characters or fewer', () => {
    expect(rules(lintKeywordField('tv,habit'))).toContain('short-keyword');
    expect(rules(lintKeywordField('gym,habit'))).not.toContain('short-keyword');
  });

  it('leaves a two character word of a spaceless script alone', () => {
    expect(rules(lintKeywordField('写真,カメラ'))).not.toContain(
      'short-keyword',
    );
    expect(rules(lintKeywordField('게임,사진'))).not.toContain('short-keyword');
  });

  it('leaves a short keyword with a digit alone', () => {
    expect(rules(lintKeywordField('3d,scanner'))).not.toContain(
      'short-keyword',
    );
    expect(rules(lintKeywordField('5g'))).not.toContain('short-keyword');
  });

  it('still flags a short latin word', () => {
    expect(
      lintKeywordField('tv,gym').filter(
        (issue) => issue.rule === 'short-keyword',
      ),
    ).toEqual([
      {
        rule: 'short-keyword',
        severity: 'warn',
        message:
          '"tv" is shorter than 3 characters; App Store Connect may ignore it.',
        offendingText: 'tv',
      },
    ]);
  });

  it('counts a character outside the bmp once against the limit and the minimum', () => {
    expect(rules(lintKeywordField('𠮷'.repeat(100)))).not.toContain(
      'over-limit',
    );
    expect(rules(lintKeywordField('𠮷'.repeat(101)))).toContain('over-limit');
    expect(rules(lintKeywordField('a𐐷'))).toContain('short-keyword');
  });
});

describe('lintDescription', () => {
  it('flags weak-hook', () => {
    expect(rules(lintDescription('Welcome to Acme, track habits.'))).toContain(
      'weak-hook',
    );
    expect(
      rules(lintDescription('Track habits and reach goals.')),
    ).not.toContain('weak-hook');
  });

  it('flags no-cta', () => {
    expect(
      rules(lintDescription('A simple habit tracker for everyone.')),
    ).toContain('no-cta');
    expect(
      rules(lintDescription('Track habits. Download now to start today.')),
    ).not.toContain('no-cta');
  });

  it('flags no-social-proof', () => {
    expect(
      rules(lintDescription('Track your habits every single day.')),
    ).toContain('no-social-proof');
    expect(
      rules(lintDescription('Loved by 2 million users worldwide.')),
    ).not.toContain('no-social-proof');
  });

  it.each([
    'Winner of Apple Design Award 2014.',
    'Winner of the Google Play Best of 2020.',
    'Proud winner of a Webby.',
    'Plan your day. BAFTA winner.',
    'From the Webby winners.',
    'Plan your day.\n** Winner of several prizes for design **',
    'Plan your day.\n* Webby Winner (2023, 2024)',
    'Apps of the Year for your day.',
    'An award-winning planner for your day.',
    'Join millions of happy planners.',
    "An Editors' Choice planner for your day.",
    'Named App of the Year for your day.',
  ])('reads "%s" as social proof', (description) => {
    expect(rules(lintDescription(description))).not.toContain(
      'no-social-proof',
    );
  });

  it.each([
    'Choose a winner for your giveaway.',
    'Pick the winner of your raffle in a tap.',
    'Winner of our giveaway.',
    'Winner of a giveaway.',
    'Be the next raffle winner.',
    'Winner of any raffle you run.',
    'Winner of tonight takes the crown.',
    'Winner of each round takes the pot.',
    'Winner of the match gets a crown.',
    'Play now and join the community of lucky winners!',
  ])('does not read "%s" as social proof', (description) => {
    expect(rules(lintDescription(description))).toContain('no-social-proof');
  });

  it('never judges a call to action or social proof it cannot read', () => {
    const japanese = rules(
      lintDescription('全世界8億人が使う写真加工アプリ。今すぐ始めよう。'),
    );

    expect(japanese).not.toContain('no-cta');
    expect(japanese).not.toContain('no-social-proof');
    expect(japanese).toContain('no-formatting');
  });

  it('flags no-formatting', () => {
    expect(
      rules(lintDescription('Track your habits every single day.')),
    ).toContain('no-formatting');
    expect(
      rules(lintDescription('Track habits.\n• Daily reminders')),
    ).not.toContain('no-formatting');
  });

  it('flags over-limit', () => {
    expect(rules(lintDescription('x'.repeat(4001)))).toContain('over-limit');
  });
});

describe('repeats of words too small to matter', () => {
  const repeated = (
    title: string,
    subtitle: string,
    languages: string[] = [],
  ) =>
    lintSubtitle(subtitle, { titleWords: [title], languages })
      .filter((issue) => issue.rule === 'repeats-title-word')
      .map((issue) => issue.offendingText);

  it.each([
    ['AT&T', 'Manage your AT&T account'],
    ['C/C++ Compiler', 'Run C code anywhere'],
    ['Учёт и бюджет', 'Доходы и расходы'],
  ])('never flags a lone letter shared with "%s"', (title, subtitle) => {
    expect(
      repeated(title, subtitle).filter((word) => word?.length === 1),
    ).toEqual([]);
  });

  it.each([
    ['Treino em Casa', 'Fique em forma', ['pt']],
    ['Rezepte für alle', 'Kochen für Freunde', ['de']],
    ['Погода на неделю', 'Карта на месяц', ['ru']],
  ])(
    'never flags the filler word "%s" shares with "%s"',
    (title, subtitle, languages) => {
      expect(repeated(title, subtitle, languages)).toEqual([]);
    },
  );

  it('still flags a word that is filler only in another language', () => {
    expect(repeated('Men Fitness', 'Workouts for men', ['pt'])).toEqual([
      'men',
    ]);
  });

  it('still flags a real word, a digit and a lone character without case', () => {
    expect(repeated('Treino em Casa', 'Casa em forma', ['pt'])).toEqual([
      'casa',
    ]);
    expect(repeated('Level 7', 'Reach 7 today')).toEqual(['7']);
    expect(repeated('猫 日記', '猫 写真')).toEqual(['猫']);
  });

  it('reads the languages in every field that compares words', () => {
    const context = { titleWords: ['Treino em Casa'], languages: ['pt'] };
    const rulesOf = (issues: LintIssue[]) => issues.map((issue) => issue.rule);

    expect(rulesOf(lintKeywordField('em,forma', context))).not.toContain(
      'repeats-title-word',
    );
    expect(
      rulesOf(lintShortDescription('Fique em forma em casa', context)),
    ).not.toContain('keyword-stuffing');
    expect(
      rulesOf(lintTitle('Fique em forma em dia', 30, 'APP_STORE', context)),
    ).not.toContain('keyword-stuffing');
  });
});
