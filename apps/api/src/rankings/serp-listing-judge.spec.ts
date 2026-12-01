import { Store } from '@prisma/client';
import { listingJudge } from './serp-listing-judge';

const row = (title: string) => ({ storeAppId: 'a', title });

describe('listingJudge', () => {
  it('judges a Google Play row on its captured short description', () => {
    const judge = listingJudge(
      Store.GOOGLE_PLAY,
      'habit tracker',
      new Map([['a', 'Habit tracker and planner']]),
    );

    expect(judge(row('Streaks'))).toEqual({
      placement: 'subtitle',
      shortDescription: 'Habit tracker and planner',
      shortDescriptionSegments: [
        { text: 'Habit', match: 'exact' },
        { text: ' ', match: 'none' },
        { text: 'tracker', match: 'exact' },
        { text: ' and planner', match: 'none' },
      ],
    });
  });

  it('reads a Google Play row without a captured listing as unknown', () => {
    const judge = listingJudge(Store.GOOGLE_PLAY, 'habit tracker', new Map());

    expect(judge(row('Streaks'))).toEqual({});
    expect(judge(row('Habit Tracker'))).toEqual({ placement: 'title' });
  });

  it('reads an empty captured Google Play short description as unknown', () => {
    const judge = listingJudge(
      Store.GOOGLE_PLAY,
      'habit tracker',
      new Map([['a', null]]),
    );

    expect(judge(row('Streaks'))).toEqual({});
    expect(judge(row('Habit Tracker'))).toEqual({ placement: 'title' });
  });

  it('judges an App Store row on the followed subtitle', () => {
    const judge = listingJudge(
      Store.APP_STORE,
      'habit tracker',
      new Map([['a', 'Habit tracker and planner']]),
    );

    expect(judge(row('Streaks'))).toEqual({
      subtitle: 'Habit tracker and planner',
      placement: 'subtitle',
      subtitleSegments: [
        { text: 'Habit', match: 'exact' },
        { text: ' ', match: 'none' },
        { text: 'tracker', match: 'exact' },
        { text: ' and planner', match: 'none' },
      ],
    });
  });

  it('reads a known empty App Store subtitle as captured', () => {
    const judge = listingJudge(
      Store.APP_STORE,
      'habit tracker',
      new Map([['a', null]]),
    );

    expect(judge(row('Streaks'))).toEqual({
      subtitle: null,
      placement: 'none',
    });
  });

  it('never answers a short description on the App Store', () => {
    const judge = listingJudge(
      Store.APP_STORE,
      'habit tracker',
      new Map([['a', 'Plan your day']]),
    );

    expect(judge(row('Habit Tracker'))).not.toHaveProperty('shortDescription');
  });
});
