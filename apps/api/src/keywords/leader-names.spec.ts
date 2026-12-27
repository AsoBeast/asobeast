import { serpLeadersOf } from '../scoring/score-signals';
import * as brandWords from './brand-words';
import { brandProfileOf, classifyKeyword } from './keyword-class';
import { asksOtherApp } from './possible-brand';

jest.mock('./brand-words', () => {
  const actual =
    jest.requireActual<typeof import('./brand-words')>('./brand-words');
  return {
    ...actual,
    titleWordsOf: jest.fn(actual.titleWordsOf),
    leaderBrandWordsOf: jest.fn(actual.leaderBrandWordsOf),
    developerWordsOf: jest.fn(actual.developerWordsOf),
  };
});

const LEADERS = 10;

const PROFILE = brandProfileOf({
  title: 'Habitly: Daily Goals',
  developer: 'Habitly Inc.',
  competitorTitles: [],
});

const judge = (top10: readonly unknown[]) => {
  const leaders = serpLeadersOf({ top10 });
  const keyword = {
    text: 'sleep coach',
    flags: [],
    serpRelevance: null,
    leaders,
  };
  const keywordClass = classifyKeyword(keyword, PROFILE);
  return {
    keywordClass,
    possibleBrand: asksOtherApp(
      ['sleep', 'coach'],
      leaders,
      PROFILE.identity,
      keywordClass,
    ),
  };
};

describe('names of the leaders of a search', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('reads the words of each leader once to class a keyword', () => {
    judge(
      Array.from({ length: LEADERS }, (_, rank) => ({
        title: `Sleep Coach ${rank}: Bedtime Stories`,
        developer: `Studio ${rank} GmbH`,
        storeAppId: `app-${rank}`,
      })),
    );

    for (const read of [
      brandWords.titleWordsOf,
      brandWords.leaderBrandWordsOf,
      brandWords.developerWordsOf,
    ]) {
      expect(jest.mocked(read).mock.calls.length).toBeLessThanOrEqual(LEADERS);
    }
  });

  it('keeps apart leaders that share a title but not a developer', () => {
    const named = (developers: readonly string[]) =>
      judge(
        developers.map((developer, rank) => ({
          title: 'Sleep Coach',
          developer,
          storeAppId: `app-${rank}`,
        })),
      ).keywordClass;

    expect(named(['Coach Labs', 'Coach Labs', 'Coach Labs'])).toBe(
      'competitorBrand',
    );
    expect(named(['One Studio', 'Two Studio', 'Six Studio'])).toBe('generic');
  });

  it('judges a stored page whose entries are broken', () => {
    expect(judge([null, 'broken', { title: 5 }])).toEqual({
      keywordClass: 'generic',
      possibleBrand: false,
    });
  });
});
