import { ratingDropped } from '../listing-events.fixture';
import {
  ratingDropFacts,
  ratingDropRow,
  ratingDropSentence,
} from './report-rating-drop';

const upper = (country: string): string => country.toUpperCase();

const MARKETS = [
  { country: 'de', from: 4.6, to: 4.3, ratingCount: 320 },
  { country: 'fr', from: 4.5, to: 4.4, ratingCount: 210 },
];

describe('rating drop wording', () => {
  it('says how far the average fell, where and over how many days', () => {
    expect(ratingDropSentence(ratingDropped(), 'My App', '🇺🇸 US', upper)).toBe(
      "My App's average rating fell from 4.66 to 4.44 in 🇺🇸 US over 7 days",
    );
    expect(ratingDropSentence(ratingDropped(), 'My App', 'US', upper)).toBe(
      "My App's average rating fell from 4.66 to 4.44 in US over 7 days",
    );
  });

  it('names the version that shipped in between', () => {
    expect(
      ratingDropSentence(
        ratingDropped({ version: '2.4' }),
        'My App',
        'US',
        upper,
      ),
    ).toBe(
      "My App's average rating fell from 4.66 to 4.44 in US over 7 days, since v2.4 shipped",
    );
  });

  it('dates the release and names the markets that also fell', () => {
    expect(
      ratingDropSentence(
        ratingDropped({
          version: '2.4',
          versionReleasedOn: '2026-10-30',
          markets: MARKETS,
        }),
        'My App',
        'US',
        upper,
      ),
    ).toBe(
      "My App's average rating fell from 4.66 to 4.44 in US over 7 days, since v2.4 shipped on 30 Oct 2026, and also fell in DE and FR",
    );
  });

  it('names the markets without a version', () => {
    expect(
      ratingDropSentence(
        ratingDropped({ markets: MARKETS.slice(0, 1) }),
        'My App',
        'US',
        upper,
      ),
    ).toBe(
      "My App's average rating fell from 4.66 to 4.44 in US over 7 days, and also fell in DE",
    );
  });

  it('adds the release day and the markets to the facts', () => {
    expect(
      ratingDropFacts(
        ratingDropped({
          version: '2.4',
          versionReleasedOn: '2026-10-30',
          markets: MARKETS,
        }),
        'US',
        upper,
      ).slice(-3),
    ).toEqual([
      { label: 'Version', value: 'v2.4' },
      { label: 'Released', value: '30 Oct 2026' },
      { label: 'Also fell in', value: 'DE 4.60 → 4.30 and FR 4.50 → 4.40' },
    ]);
  });

  it('counts the days between the two snapshots', () => {
    expect(
      ratingDropSentence(
        ratingDropped({ fromDate: '2026-10-26' }),
        'My App',
        'US',
        upper,
      ),
    ).toContain('over 8 days');
  });

  it('lists the facts in order, the version only when known', () => {
    expect(ratingDropFacts(ratingDropped(), 'US', upper)).toEqual([
      { label: 'Market', value: 'US' },
      { label: 'Rating', value: '4.66 → 4.44' },
      { label: 'Drop', value: '2 tenths' },
      { label: 'Ratings', value: '1,200 → 1,260' },
      { label: 'Period', value: '27 Oct to 3 Nov 2026' },
    ]);
    expect(
      ratingDropFacts(
        ratingDropped({ dropTenths: 1, version: '2.4' }),
        'US',
        upper,
      ),
    ).toEqual(
      expect.arrayContaining([
        { label: 'Drop', value: '1 tenth' },
        { label: 'Version', value: 'v2.4' },
      ]),
    );
  });

  it('builds a move row with the drop and the version', () => {
    expect(ratingDropRow(ratingDropped())).toEqual({
      kind: 'move',
      label: 'Average rating',
      from: '4.66',
      to: '4.44',
      note: 'down 2 tenths',
    });
    expect(ratingDropRow(ratingDropped({ version: '2.4' })).note).toBe(
      'down 2 tenths · v2.4',
    );
  });
});

describe('rating drop version label', () => {
  it('never doubles the v of a version that carries one', () => {
    expect(ratingDropRow(ratingDropped({ version: 'v2.4' })).note).toBe(
      'down 2 tenths · v2.4',
    );
  });
});
