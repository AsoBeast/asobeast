import { ACTION_RULE_TITLES } from '@asobeast/shared';
import {
  actionOpened,
  digest,
  dropped,
  droppedOut,
  improved,
  metadata,
  negative,
  newReview,
} from '../email-fixtures.fixture';
import {
  chartEntered,
  chartLeft,
  chartMilestone,
} from '../chart-events.fixture';
import { firstRanking, milestone, overtake } from '../rank-events.fixture';
import { Translator } from '../../i18n/translator';
import {
  appDelisted,
  appUnlistedMarket,
  funnelSpike,
  ratingDropped,
  reviewSpike,
} from '../listing-events.fixture';
import {
  foldedMilestoneSentence,
  listPhrase,
  plural,
  sentenceOf,
} from './report-sentences';

const withFlags = (payload: Parameters<typeof sentenceOf>[0]) =>
  sentenceOf(payload, true);

const reviewOf = (review: Partial<typeof newReview.review>) => ({
  ...newReview,
  review: { ...newReview.review, ...review },
});

describe('sentenceOf', () => {
  it('says a new review with its author, version and words', () => {
    expect(withFlags(newReview)).toEqual({
      emoji: '⭐',
      text: 'A 5 star review of My App from Alex, v2.0.0: "Best habit tracker I have used"',
    });
  });

  it('warns about a low new review', () => {
    expect(withFlags(reviewOf({ score: 2 })).emoji).toBe('⚠️');
    expect(withFlags(reviewOf({ score: 3 })).emoji).toBe('⭐');
  });

  it('leaves the author out of a new review without one', () => {
    expect(withFlags(reviewOf({ author: null })).text).toBe(
      'A 5 star review of My App, v2.0.0: "Best habit tracker I have used"',
    );
    expect(withFlags(reviewOf({ author: '   ' })).text).toBe(
      'A 5 star review of My App, v2.0.0: "Best habit tracker I have used"',
    );
  });

  it('names a rating only new review', () => {
    expect(withFlags(reviewOf({ text: ' ' })).text).toBe(
      'A 5 star review of My App from Alex, v2.0.0: no written review',
    );
  });

  it('clips a long author with one ellipsis', () => {
    const text = withFlags(reviewOf({ author: 'a'.repeat(100) })).text;

    expect(text).toContain(` from ${'a'.repeat(79)}…, v2.0.0`);
  });

  it('says a drop with the storefront flag', () => {
    expect(withFlags(dropped)).toEqual({
      emoji: '📉',
      text: 'My App dropped from #4 to #12 for "fitness app" in 🇺🇸 US',
    });
  });

  it('says a drop out of the checked depth', () => {
    expect(withFlags(droppedOut).text).toBe(
      'My App fell out of the top 100 for "fitness app" in 🇺🇸 US, from #3',
    );
  });

  it('says when the store lists no apps for a drop', () => {
    expect(withFlags({ ...droppedOut, toResultCount: 0 }).text).toBe(
      'My App dropped from #3 for "fitness app" in 🇺🇸 US: the store lists no apps for this search',
    );
    expect(withFlags({ ...droppedOut, toResultCount: 40 }).text).toBe(
      'My App fell out of the top 100 for "fitness app" in 🇺🇸 US, from #3',
    );
  });

  it('prints the storefront without a flag where the channel draws none', () => {
    expect(sentenceOf(dropped, false).text).toBe(
      'My App dropped from #4 to #12 for "fitness app" in US',
    );
  });

  describe('after a gap in the checks', () => {
    const clause = ', compared with the check on 3 Dec 2026';

    it('names the check a drop compares with', () => {
      expect(withFlags({ ...dropped, fromDate: '2026-12-03' }).text).toBe(
        `My App dropped from #4 to #12 for "fitness app" in 🇺🇸 US${clause}`,
      );
    });

    it('keeps a drop after a normal day as it was', () => {
      expect(withFlags(dropped).text).toBe(
        'My App dropped from #4 to #12 for "fitness app" in 🇺🇸 US',
      );
    });

    it.each([
      ['a drop to nothing listed', { ...droppedOut, toResultCount: 0 }],
      ['a fall out of the top', droppedOut],
      ['an improvement', improved],
      ['a milestone', milestone()],
      ['an overtake', overtake()],
    ])('ends %s with the day it compares with', (_, payload) => {
      expect(withFlags({ ...payload, fromDate: '2026-12-03' }).text).toBe(
        `${withFlags(payload).text}${clause}`,
      );
    });
  });

  it('says an improvement, also from outside the checked depth', () => {
    expect(withFlags(improved)).toEqual({
      emoji: '📈',
      text: 'My App climbed from #20 to #7 for "habit tracker" in 🇩🇪 DE',
    });
    expect(withFlags({ ...improved, from: null }).text).toBe(
      'My App climbed from outside the top 200 to #7 for "habit tracker" in 🇩🇪 DE',
    );
  });

  it('says nothing listed for an improvement from a search without apps', () => {
    expect(
      withFlags({ ...improved, from: null, fromResultCount: 0 }).text,
    ).toBe(
      'My App climbed from nothing listed to #7 for "habit tracker" in 🇩🇪 DE',
    );
  });

  it('says a milestone with the glyph of its direction', () => {
    expect(withFlags(milestone())).toEqual({
      emoji: '🏅',
      text: 'My App entered the top 10 for "habit tracker" in 🇺🇸 US: #14 → #8',
    });
    expect(withFlags(milestone({ tier: 1, from: 2, to: 1 })).emoji).toBe('🏆');
    expect(withFlags(milestone({ direction: 'left' })).emoji).toBe('🔻');
  });

  it('says nothing listed when the store lists no apps on one side of a milestone', () => {
    expect(
      withFlags(milestone({ direction: 'left', to: null, toResultCount: 0 }))
        .text,
    ).toBe(
      'My App left the top 10 for "habit tracker" in 🇺🇸 US: #14 → nothing listed',
    );
    expect(withFlags(milestone({ direction: 'left', to: null })).text).toBe(
      'My App left the top 10 for "habit tracker" in 🇺🇸 US: #14 → outside the top 200',
    );
    expect(withFlags(milestone({ from: null, fromResultCount: 0 })).text).toBe(
      'My App entered the top 10 for "habit tracker" in 🇺🇸 US: nothing listed → #8',
    );
  });

  it('says a first ranking in the language it is given', () => {
    const translate = new Translator().bind('en-XA', 'alerts');

    expect(sentenceOf(firstRanking(), false, translate)).toEqual({
      emoji: '✨',
      text: '[My App ráñkš fór "habit tracker" íñ US fór ţhé fíršţ ţímé, áţ #37 one two t]',
    });
  });

  it('says a first ranking of a keyword with no market', () => {
    const keyword = { ...firstRanking().keyword, country: '' };

    expect(sentenceOf({ ...firstRanking(), keyword }, false).text).toBe(
      'My App ranks for "habit tracker" for the first time, at #37',
    );
  });

  it('names an app without a name in the language it is given', () => {
    const translate = new Translator().bind('en-XA', 'alerts');
    const unnamed = {
      ...firstRanking(),
      app: { ...firstRanking().app, name: null },
    };

    expect(sentenceOf(unnamed, false).text).toMatch(/^An app ranks for /);
    expect(sentenceOf(unnamed, false, translate).text).toMatch(
      /^\[\[Añ áþþ on\] ráñkš fór /,
    );
  });

  it('says a first ranking and an overtake', () => {
    expect(withFlags(firstRanking())).toEqual({
      emoji: '✨',
      text: 'My App ranks for "habit tracker" in 🇺🇸 US for the first time, at #37',
    });
    expect(withFlags(overtake())).toEqual({
      emoji: '⚔️',
      text: 'Rival Focus overtook My App for "habit tracker" in 🇺🇸 US: Rival Focus #9 → #4, My App #5 → #6',
    });
  });

  it('names the changed fields of a listing in one phrase', () => {
    expect(withFlags(metadata)).toEqual({
      emoji: '📝',
      text: 'My App changed its title and icon',
    });
    expect(
      withFlags({
        ...metadata,
        changes: [
          { field: 'title', before: 'a', after: 'b' },
          { field: 'subtitle', before: 'a', after: 'b' },
          { field: 'whatsNew', before: 'a', after: 'b' },
        ],
      }).text,
    ).toBe("My App changed its title, subtitle and what's new");
  });

  it('calls out a competitor that changed its listing', () => {
    expect(
      withFlags({
        ...metadata,
        app: { id: 'c', name: 'Piñata Farms', isCompetitor: true },
        changes: [{ field: 'icon', before: 'x', after: 'y' }],
      }).text,
    ).toBe('Piñata Farms, a competitor, changed its icon');
  });

  it('says a negative review with its score, version and words', () => {
    expect(withFlags(negative)).toEqual({
      emoji: '⚠️',
      text: 'A 1 star review of My App, v2.0.0: "Crashes on <launch>"',
    });
  });

  it('names a rating only review without a version', () => {
    expect(
      withFlags({
        ...negative,
        review: { ...negative.review, text: '', version: null },
      }).text,
    ).toBe('A 1 star review of My App: no written review');
  });

  it('lists the entrants of a top 10', () => {
    expect(
      withFlags({
        event: 'serp.entrant',
        occurredAt: dropped.occurredAt,
        keyword: { ...dropped.keyword, text: 'memes' },
        date: '2026-10-24',
        entrants: [
          {
            position: 3,
            storeAppId: 's',
            title: 'CloneAI AI Video Generator',
            appId: null,
            isCompetitor: false,
          },
        ],
      }),
    ).toEqual({
      emoji: '🆕',
      text: 'New in the top 10 for "memes" in 🇺🇸 US: #3 CloneAI AI Video Generator',
    });
  });

  it('says a new and a reopened action', () => {
    const title = ACTION_RULE_TITLES['keyword.add_uncovered'];

    expect(withFlags(actionOpened)).toEqual({
      emoji: '🎯',
      text: `High priority action for Alpha: ${title} (impact 71)`,
    });
    expect(
      withFlags({
        ...actionOpened,
        action: { ...actionOpened.action, reopened: true },
      }).text,
    ).toBe(`High priority action reopened for Alpha: ${title} (impact 71)`);
  });

  it('says the weekly digest with its apps and dates', () => {
    expect(withFlags(digest)).toEqual({
      emoji: '🗓️',
      text: 'Weekly digest: 12 apps, 6 to 13 Jul 2026',
    });
  });

  it('names an app the payload sent without a name', () => {
    expect(
      withFlags({ ...dropped, app: { id: 'x', name: null } }).text,
    ).toMatch(/^An app dropped/);
  });
});

describe('sentenceOf for the chart events', () => {
  it('says a chart entry with and without the storefront flag', () => {
    expect(withFlags(chartEntered())).toEqual({
      emoji: '📈',
      text: 'My App entered Top free · Productivity (🇺🇸 US), at #7',
    });
    expect(sentenceOf(chartEntered(), false).text).toBe(
      'My App entered Top free · Productivity (US), at #7',
    );
  });

  it('says a chart exit', () => {
    expect(withFlags(chartLeft())).toEqual({
      emoji: '📉',
      text: 'My App left Top free · Productivity (🇺🇸 US), from #7',
    });
    expect(sentenceOf(chartLeft(), false).text).toBe(
      'My App left Top free · Productivity (US), from #7',
    );
  });

  it('says a chart milestone with the glyph of its tier', () => {
    expect(withFlags(chartMilestone())).toEqual({
      emoji: '🏅',
      text: 'My App entered the top 10 in Top free · Productivity (🇺🇸 US): #14 → #8',
    });
    expect(sentenceOf(chartMilestone(), false).text).toBe(
      'My App entered the top 10 in Top free · Productivity (US): #14 → #8',
    );
    expect(withFlags(chartMilestone({ tier: 1, from: 2, to: 1 }))).toEqual({
      emoji: '🏆',
      text: 'My App reached first place in Top free · Productivity (🇺🇸 US): #2 → #1',
    });
  });

  it('says a lost chart milestone with the falling glyph', () => {
    expect(
      withFlags(chartMilestone({ direction: 'left', from: 8, to: 12 })),
    ).toEqual({
      emoji: '📉',
      text: 'My App left the top 10 in Top free · Productivity (🇺🇸 US): #8 → #12',
    });
    expect(
      withFlags(chartMilestone({ direction: 'left', from: 7, to: null })).text,
    ).toBe(
      'My App left the top 10 in Top free · Productivity (🇺🇸 US): #7 → outside the top 100',
    );
  });

  it('names an app the chart event sent without a name', () => {
    expect(
      withFlags(chartEntered({ app: { id: 'a', name: null } })),
    ).toMatchObject({
      emoji: '📈',
      text: 'An app entered Top free · Productivity (🇺🇸 US), at #7',
    });
  });
});

describe('listPhrase', () => {
  it('joins one, two and many items', () => {
    expect(listPhrase(['icon'])).toBe('icon');
    expect(listPhrase(['title', 'icon'])).toBe('title and icon');
    expect(listPhrase(['a', 'b', 'c'])).toBe('a, b and c');
  });
});

describe('plural', () => {
  it('counts one and many', () => {
    expect(plural(1, 'change')).toBe('1 change');
    expect(plural(218, 'change')).toBe('218 changes');
  });
});

describe('sentenceOf for the rating and review events', () => {
  it('words a rating drop with its market and an emoji', () => {
    expect(withFlags(ratingDropped())).toEqual({
      emoji: '📉',
      text: "My App's average rating fell from 4.66 to 4.44 in 🇺🇸 US over 7 days",
    });
    expect(sentenceOf(ratingDropped(), false).text).toContain('in US over');
  });

  it('words a review spike with an emoji', () => {
    expect(withFlags(reviewSpike())).toEqual({
      emoji: '💬',
      text: 'A spike of 34 reviews for My App on 2 Nov 2026: median 4 a day, 71% at 2 stars or lower',
    });
  });
});

describe('sentenceOf for the store funnel events', () => {
  it('words a spike in the language it is given', () => {
    const translate = new Translator().bind('en-XA', 'alerts');

    expect(withFlags(funnelSpike()).text).toMatch(
      /^Browse impressions of My App were 6 times/,
    );
    expect(sentenceOf(funnelSpike(), false, translate).text).toMatch(
      /^\[Brówšé ímþréššíóñš óf My App .*\]$/,
    );
  });
});

describe('sentenceOf for the availability events', () => {
  it('words a delisting and an unlisted market with their emoji', () => {
    expect(withFlags(appDelisted())).toEqual({
      emoji: '🚫',
      text: 'My App is no longer listed in the App Store (🇺🇸 US)',
    });
    expect(withFlags(appUnlistedMarket())).toEqual({
      emoji: '🌍',
      text: 'My App is no longer listed in the App Store in 🇩🇪 DE, where 12 keywords are tracked',
    });
  });
});

describe('foldedMilestoneSentence', () => {
  it.each([
    [10, 2, 'Where Am I? lost 2 top 10 spots in US'],
    [3, 1, 'Where Am I? lost 1 top 3 spot in US'],
    [1, 3, 'Where Am I? lost first place for 3 keywords in US'],
    [1, 1, 'Where Am I? lost first place for 1 keyword in US'],
  ] as const)('folds tier %p with %p keywords', (tier, count, sentence) => {
    expect(foldedMilestoneSentence('Where Am I?', tier, count, 'US')).toBe(
      sentence,
    );
  });
});
