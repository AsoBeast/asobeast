import { contextApp } from './rules/rule-context.fixture';
import { LISTING_LOSS_RULES, listingLost } from './listing-loss';

describe('listingLost', () => {
  const listed = contextApp();
  const delisted = contextApp({ delisted: true });
  const unlistedInDe = contextApp({ unlistedMarkets: new Set(['de']) });

  it.each([...LISTING_LOSS_RULES])(
    'holds %s of a delisted app in any market',
    (rule) => {
      expect(listingLost(delisted, rule, 'us')).toBe(true);
      expect(listingLost(delisted, rule, 'jp')).toBe(true);
    },
  );

  it('holds a rule in a market the store stopped listing the app in', () => {
    expect(listingLost(unlistedInDe, 'keyword.defend', 'de')).toBe(true);
    expect(listingLost(unlistedInDe, 'keyword.defend', 'us')).toBe(false);
  });

  it('never holds a conversion action', () => {
    expect(listingLost(delisted, 'conversion.investigate_drop', 'us')).toBe(
      false,
    );
  });

  it('holds a lint action of a delisted app in any market', () => {
    expect(listingLost(delisted, 'metadata.fix_lint', 'us')).toBe(true);
    expect(listingLost(delisted, 'metadata.fix_lint', 'jp')).toBe(true);
  });

  it('holds a lint action only in an unlisted market', () => {
    expect(listingLost(unlistedInDe, 'metadata.fix_lint', 'de')).toBe(true);
    expect(listingLost(unlistedInDe, 'metadata.fix_lint', 'us')).toBe(false);
  });

  it('holds nothing of a listed app', () => {
    for (const rule of LISTING_LOSS_RULES) {
      expect(listingLost(listed, rule, 'us')).toBe(false);
    }
  });
});
