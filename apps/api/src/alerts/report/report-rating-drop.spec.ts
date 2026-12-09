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

const SHIPPED = {
  version: '2.4',
  release: { version: '2.4', releasedOn: '2026-10-30' },
};
const HOTFIX = {
  version: '3.0',
  release: { version: '2.0', releasedOn: '2026-10-28' },
};

describe('rating drop wording', () => {
  it('says how far the average fell, where and over how many days', () => {
    expect(ratingDropSentence(ratingDropped(), 'My App', '🇺🇸 US', upper)).toBe(
      "My App's average rating fell from 4.66 to 4.44 in 🇺🇸 US over 7 days",
    );
    expect(ratingDropSentence(ratingDropped(), 'My App', 'US', upper)).toBe(
      "My App's average rating fell from 4.66 to 4.44 in US over 7 days",
    );
  });

  it('names no version the drop was already visible before', () => {
    expect(
      ratingDropSentence(
        ratingDropped({ version: '3.0' }),
        'My App',
        'US',
        upper,
      ),
    ).toBe("My App's average rating fell from 4.66 to 4.44 in US over 7 days");
  });

  it('names the release the drop followed, not the newest version', () => {
    expect(
      ratingDropSentence(ratingDropped(HOTFIX), 'My App', 'US', upper),
    ).toBe(
      "My App's average rating fell from 4.66 to 4.44 in US over 7 days, since v2.0 shipped on 28 Oct 2026",
    );
  });

  it('dates the release and names the markets that also fell', () => {
    expect(
      ratingDropSentence(
        ratingDropped({ ...SHIPPED, markets: MARKETS }),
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

  it('adds the release and the markets to the facts', () => {
    expect(
      ratingDropFacts(
        ratingDropped({ ...SHIPPED, markets: MARKETS }),
        'US',
        upper,
      ).slice(-3),
    ).toEqual([
      { label: 'Version', value: 'v2.4' },
      { label: 'After release', value: 'v2.4 on 30 Oct 2026' },
      { label: 'Also fell in', value: 'DE 4.60 → 4.30 and FR 4.50 → 4.40' },
    ]);
  });

  it('keeps the newest version and names the release behind the drop in the facts', () => {
    expect(ratingDropFacts(ratingDropped(HOTFIX), 'US', upper)).toEqual(
      expect.arrayContaining([
        { label: 'Version', value: 'v3.0' },
        { label: 'After release', value: 'v2.0 on 28 Oct 2026' },
      ]),
    );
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
    expect(
      ratingDropFacts(ratingDropped({ version: '2.4' }), 'US', upper).map(
        (fact) => fact.label,
      ),
    ).not.toContain('After release');
  });

  it('builds a move row with the drop and the release', () => {
    expect(ratingDropRow(ratingDropped())).toEqual({
      kind: 'move',
      label: 'Average rating',
      from: '4.66',
      to: '4.44',
      note: 'down 2 tenths',
    });
    expect(ratingDropRow(ratingDropped(SHIPPED)).note).toBe(
      'down 2 tenths · v2.4',
    );
    expect(ratingDropRow(ratingDropped({ version: '2.4' })).note).toBe(
      'down 2 tenths',
    );
  });
});

describe('rating drop version label', () => {
  it('never doubles the v of a version that carries one', () => {
    expect(
      ratingDropRow(
        ratingDropped({
          release: { version: 'v2.4', releasedOn: '2026-10-30' },
        }),
      ).note,
    ).toBe('down 2 tenths · v2.4');
  });
});
