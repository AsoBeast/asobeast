import {
  delistedPayload,
  ratingDroppedPayload,
  ratingSpikePayload,
  unlistedMarketPayload,
} from './listing-alert-payloads';
import type { RatingDrop } from './rating-drop';

const drop: RatingDrop = {
  from: 4.66,
  to: 4.44,
  fromCount: 1200,
  toCount: 1260,
  fromDate: '2026-10-27',
  toDate: '2026-11-03',
  dropTenths: 2,
  version: '2.4',
};

describe('ratingDroppedPayload', () => {
  it('names the app, its home storefront, the drop and the action', () => {
    expect(
      ratingDroppedPayload(
        { id: 'app_1', name: 'My App', country: 'us' },
        drop,
        'act_1',
        new Date('2026-11-03T03:10:00.000Z'),
      ),
    ).toEqual({
      event: 'rating.dropped',
      occurredAt: '2026-11-03T03:10:00.000Z',
      app: { id: 'app_1', name: 'My App' },
      country: 'us',
      ...drop,
      actionId: 'act_1',
    });
  });

  it('keeps the release and the markets the drop carries', () => {
    const markets = [{ country: 'de', from: 4.6, to: 4.3, ratingCount: 300 }];
    expect(
      ratingDroppedPayload(
        { id: 'app_1', name: 'My App', country: 'us' },
        {
          ...drop,
          release: { version: '2.4', releasedOn: '2026-10-30' },
          markets,
        },
        null,
        new Date('2026-11-03T03:10:00.000Z'),
      ),
    ).toEqual(
      expect.objectContaining({
        release: { version: '2.4', releasedOn: '2026-10-30' },
        markets,
      }),
    );
  });
});

describe('ratingSpikePayload', () => {
  it('carries the judged day, not the moment of the capture', () => {
    expect(
      ratingSpikePayload(
        { id: 'app_2', name: 'Rival', country: 'us' },
        { date: '2026-11-02', added: 240, usual: 30 },
        new Date('2026-11-03T00:10:00.000Z'),
      ),
    ).toEqual({
      event: 'competitor.rating_spike',
      occurredAt: '2026-11-03T00:10:00.000Z',
      app: { id: 'app_2', name: 'Rival', isCompetitor: true },
      date: '2026-11-02',
      added: 240,
      usual: 30,
    });
  });
});

describe('availability payloads', () => {
  const app = {
    id: 'app_1',
    name: 'My App',
    country: 'us',
    store: 'APP_STORE' as const,
    isCompetitor: false,
  };
  const now = new Date('2026-11-03T03:10:00.000Z');

  it('describes a delisting in the home storefront', () => {
    expect(delistedPayload(app, now)).toEqual({
      event: 'app.delisted',
      occurredAt: '2026-11-03T03:10:00.000Z',
      app: { id: 'app_1', name: 'My App', isCompetitor: false },
      store: 'APP_STORE',
      country: 'us',
      date: '2026-11-03',
    });
  });

  it('describes a lost market with its tracked keywords', () => {
    expect(unlistedMarketPayload(app, 'de', 12, now)).toMatchObject({
      event: 'app.unlisted_market',
      country: 'us',
      market: 'de',
      trackedKeywords: 12,
      date: '2026-11-03',
    });
  });
});
