import { Store } from '@prisma/client';
import { fieldSwaps } from './field-swap';
import { buildListingAudit } from './listing-audit-builder';
import { inputs, sourcesOf, texts, tracked } from './listing-audit.fixture';
import { appNamesIn, swapFactsOf, unwantedWords } from './swap-facts';

const incoming = { ...tracked('new phrase'), opportunity: 50 };

const ranked = (text: string, country = 'us') => ({
  ...tracked(text, country),
  latestPosition: 4,
});

describe('appNamesIn', () => {
  it.each([
    ['StudyGe: World Map Quiz', [], ['StudyGe']],
    ['Habit Tracker - Habitify', [], ['Habit Tracker', 'Habitify']],
    ['Sleep Sounds | Calm', [], ['Sleep Sounds', 'Calm']],
    ['Where Am I? GeoGuess', [], ['Where Am I GeoGuess']],
    [
      'Photo Editor - Snap Studio: Filters and Fonts',
      ['Snap Studio'],
      ['Photo Editor', 'Snap Studio'],
    ],
    ['Budget Planner Pro', [], ['Budget Planner Pro']],
    ['', [], []],
  ])('reads the names of "%s"', (title, ownNames, names) => {
    expect(
      appNamesIn(title, ownNames).map((name) =>
        name.trim().replace(/\s+/g, ' '),
      ),
    ).toEqual(names);
  });
});

describe('swapFactsOf', () => {
  it('never keeps a keyword field word the listing check says to remove', () => {
    const view = texts({ title: 'Penny Budget', subtitle: 'Bills' });
    const audit = inputs(Store.APP_STORE, view, {
      appName: 'Penny Budget',
      active: [ranked('budget'), ranked('saving')],
      sources: sourcesOf(view, [
        { localization: 'en-US', phrases: ['budget', 'money', 'saving'] },
      ]),
    });
    const built = buildListingAudit(audit);

    expect(
      fieldSwaps(swapFactsOf(audit, built, audit.active))(
        'keywordField',
        'budget,money,saving',
        incoming,
      ).keeps,
    ).toEqual(['saving']);
  });

  it('counts the keywords of every market that shows the same text', () => {
    const view = texts({ title: 'Penny', subtitle: 'Credit, cash, savings' });
    const sources = {
      ...sourcesOf(view),
      listings: new Map([
        ['us', view],
        ['ca', { ...view, id: 'ca' }],
        ['gb', texts({ title: 'Penny', subtitle: 'Cash and bills' })],
      ]),
    };
    const audit = inputs(Store.APP_STORE, view, {
      active: [ranked('credit')],
      sources,
    });
    const keywords = [
      ranked('credit'),
      ranked('savings', 'ca'),
      ranked('cash', 'gb'),
      ranked('credit cash', 'fr'),
    ];
    const keepsWith = (count: number) =>
      fieldSwaps(
        swapFactsOf(audit, buildListingAudit(audit), keywords.slice(0, count)),
      )('subtitle', 'Credit, cash, savings', incoming).keeps;

    expect(keepsWith(1)).toEqual(['credit']);
    expect(keepsWith(2)).toEqual(['credit', 'savings']);
    expect(keepsWith(3)).toEqual(['credit', 'savings']);
    expect(keepsWith(4)).toEqual(['credit', 'cash', 'savings']);
  });

  it('counts a market that reads the text as a second localization', () => {
    const home = texts({ title: 'Penny', subtitle: 'Gastos y ahorro' });
    const audit = inputs(Store.APP_STORE, home, {
      app: { store: Store.APP_STORE, country: 'mx', defaultLocalization: null },
      market: 'mx',
      sources: {
        ...sourcesOf(home),
        listings: new Map([
          ['mx', home],
          ['us', texts({ title: 'Penny', subtitle: 'Budget' })],
        ]),
        localized: new Map([
          ['us', [{ localization: 'es-MX', texts: { ...home, id: 'us' } }]],
        ]),
      },
    });

    expect(
      fieldSwaps(
        swapFactsOf(audit, buildListingAudit(audit), [ranked('ahorro')]),
      )('subtitle', 'Gastos y ahorro', incoming).keeps,
    ).toEqual(['ahorro']);
  });

  it('weighs a full description for thousands of keywords in well under a second', () => {
    const description = Array.from(
      { length: 600 },
      (_, index) => `word${index}`,
    ).join(' ');
    const view = texts({ title: 'Penny', description });
    const audit = inputs(Store.GOOGLE_PLAY, view);
    const keywords = Array.from({ length: 5000 }, (_, index) =>
      ranked(`term${index % 900} word${index}`),
    );
    const started = performance.now();
    const { keeps } = fieldSwaps(
      swapFactsOf(audit, buildListingAudit(audit), keywords),
    )('description', description, incoming);

    expect(performance.now() - started).toBeLessThan(1000);
    expect(keeps).toHaveLength(600);
  });
});

describe('unwantedWords', () => {
  const issue = (rule: string, offendingText: string, severity = 'error') => ({
    rule,
    offendingText,
    severity: severity as 'error' | 'warn',
    message: '',
  });

  it('names single words of errors, never of warnings, spacing or a phrase', () => {
    const words = unwantedWords(
      [
        {
          field: 'title',
          value: '',
          chars: 0,
          limit: 30,
          indexed: true,
          issues: [
            issue('policy-term', 'Free'),
            issue('policy-term', 'download now'),
            issue('space-after-comma', ', b'),
            issue('keyword-stuffing', 'budget', 'warn'),
          ],
        },
      ],
      'title',
    );

    expect([...words]).toEqual(['free']);
  });
});
