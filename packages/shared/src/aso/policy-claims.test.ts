import { describe, expect, it } from 'vitest';
import { ownNamesOf } from './own-names';
import {
  offersFree,
  policyClaims,
  unprovableClaims,
  withoutClaims,
  type PolicyField,
} from './policy-claims';

const claims = (text: string, field: PolicyField) =>
  Object.fromEntries(
    policyClaims(text, field).map(({ term, claim }) => [term, claim]),
  );

describe('policyClaims', () => {
  it.each<[string, PolicyField, Record<string, boolean>]>([
    ['Zillow: Homes for Sale & Rent', 'title', { sale: false }],
    [
      'Find homes for sale and rent near you',
      'shortDescription',
      { sale: false },
    ],
    ['Cars for Sale', 'title', { sale: false }],
    ['CarGurus: Used & New Cars', 'title', { new: false }],
    ['New York Travel Guide', 'title', { new: false }],
    ['Habit Sale', 'title', { sale: false }],
    ['Best Habit Tracker', 'title', { best: true }],
    ['Free VPN Proxy', 'title', { free: true }],
    ['Habit Tracker: Best Streaks', 'title', { best: true }],
    ['Habit Tracker #1', 'title', { '#1': true }],
    ['#1 Habit Tracker', 'title', { '#1': true }],
    ['Free Fire', 'title', { free: true }],
    ['Top Eleven', 'title', { top: true }],
    ['Free Fire: Battlegrounds', 'title', { free: false }],
    ['Top Gear: Car Magazine', 'title', { top: false }],
    ['Hands-Free Calls', 'title', { free: false }],
    ['Plastic-Free Living', 'title', { free: false }],
    ['Plastic Free Living', 'title', { free: true }],
    ['Hands Free Dialer', 'title', { free: false }],
    ['Gluten Free Recipes', 'title', { free: false }],
    ['Crop Top Designs', 'title', { top: false }],
    ['Best Friends Chat', 'title', { best: false }],
    ['Top Gear Racing', 'title', { top: false }],
    ['Free Kick Football', 'title', { free: false }],
    ['The Best Habit Tracker', 'title', { best: true }],
    ['Your Free VPN Proxy', 'title', { free: true }],
    ['The Top Charts', 'title', { top: true }],
    ['PDF Reader Free', 'title', { free: true }],
    ['Photo Editor Best Filters', 'title', { best: true }],
    ['Gluten Free Recipes Free', 'title', { free: true }],
    ['Photo Editor Free Download', 'title', { free: true }],
    ['VPN Free Unlimited', 'title', { free: true }],
    ['Photo Editor Free for Android', 'title', { free: true }],
    ['Chat Bot Top Rated', 'title', { top: true }],
    ['Best Friends Free Download', 'title', { best: false, free: true }],
    ['Best Friends 50% Off', 'title', { best: false, '50% Off': true }],
    ['Best Friends 2', 'title', { best: false }],
    ['Notes 50%-off', 'title', { '50%-off': true }],
    ['Photo Editor Free Filters', 'title', { free: true }],
    ['VPN Proxy Free Fast', 'title', { free: true }],
    ['Music Player Free Music', 'title', { free: true }],
    ['Scanner Free PDF', 'title', { free: true }],
    ['Movies Free Streaming', 'title', { free: true }],
    ['Puzzle Games Free Offline', 'title', { free: true }],
    ['Antivirus Free Cleaner', 'title', { free: true }],
    ['Free-to-Play', 'title', { free: true }],
    ['Sugar Free Recipes', 'title', { free: false }],
    ['Ad-Free', 'title', { free: false }],
    ['ad free', 'title', { free: false }],
    ['Recipes Gluten Free', 'title', { free: false }],
    ['Duty Free Deals', 'title', { free: false }],
    ['Sugar free today', 'shortDescription', { free: false }],
    ['Ringtones Top Songs', 'title', { top: true }],
    ['Wallpapers Best Themes', 'title', { best: true }],
    ['Tank Top Maker', 'title', { top: false }],
    ['Free Kick Free Today', 'title', { free: true }],
    ['Notes 50% off sale', 'shortDescription', { sale: true }],
    ['Notes 50%-off sale', 'shortDescription', { sale: true }],
    ['Big sale today', 'shortDescription', { sale: true }],
    ['Big Sale!', 'shortDescription', { sale: false }],
    ['Big Sale. Shop deals', 'shortDescription', { sale: false }],
    ['Top new apps for notes', 'shortDescription', { top: true, new: true }],
    [
      'Download now and build habits',
      'shortDescription',
      { 'download now': true },
    ],
    ['Your number one planner', 'shortDescription', { 'number one': true }],
    ['The best way to build habits', 'shortDescription', { best: false }],
    ['Breaking news and top stories', 'shortDescription', { top: false }],
    ['Top-rated notes for teams', 'shortDescription', { top: false }],
    ['Save $5 on discount plans', 'shortDescription', { discount: false }],
    ['Plans at $5 discount', 'shortDescription', { discount: true }],
  ])('judges "%s" as a %s', (text, field, expected) => {
    expect(claims(text, field)).toEqual(expected);
  });

  it('names a term once however often it appears', () => {
    expect(policyClaims('Best notes, best lists', 'shortDescription')).toEqual([
      { term: 'best', claim: false },
    ]);
  });

  it('reads a term as a claim when any of its uses is one', () => {
    expect(
      policyClaims('The best way to plan, best price ever', 'shortDescription'),
    ).toEqual([{ term: 'best', claim: true }]);
  });

  it.each([
    'Bestie Chat',
    'Topaz Wallet',
    'Freedom Journal',
    'Newsroom',
    'Sucré Salé',
    'Sucre\u0301 Sale\u0301',
  ])('finds no term in "%s"', (text) => {
    expect(policyClaims(text, 'title')).toEqual([]);
  });
});

describe('policyClaims with the names of the app', () => {
  const named = (
    text: string,
    ownNames: string[],
    field: PolicyField = 'title',
  ) =>
    Object.fromEntries(
      policyClaims(text, field, ownNames).map(({ term, claim }) => [
        term,
        claim,
      ]),
    );

  it('reads no claim in a title that is the name of the app', () => {
    expect(
      policyClaims('Free Fire', 'title', [
        'Garena',
        'com',
        'dts',
        'freefireth',
      ]),
    ).toEqual([]);
    expect(policyClaims('Free Fire', 'title')).toEqual([
      { term: 'free', claim: true },
    ]);
  });

  it.each<[string, string[]]>([
    ['Best Buy', ['com', 'bestbuy']],
    ['Top Hat', ['com', 'tophat']],
    ['Free Music', ['com', 'freemusic', 'player']],
    ['Sale Price Tracker', ['com', 'salepricetracker']],
  ])('reads "%s" as the name of the app', (title, ownNames) => {
    expect(policyClaims(title, 'title', ownNames)).toEqual([]);
  });

  it('reads the opening words the package spells as a name', () => {
    expect(
      named('Best Buy Deals Finder', ['Best Buy', 'com', 'bestbuy', 'android']),
    ).toEqual({ best: false });
    expect(
      named('Best Buy Deals: Best Prices', ['com', 'bestbuy', 'android']),
    ).toEqual({ best: true });
  });

  it.each<[string, string[], Record<string, boolean>]>([
    [
      'Best App Notes',
      ['Best Apps Studio', 'com', 'bestapps', 'notes'],
      { best: true },
    ],
    [
      'Notes: Best App for Lists',
      ['Best Apps Studio', 'com', 'bestapps', 'notes'],
      { best: true },
    ],
    [
      'Free VPN Fast Unlimited',
      ['Fast Apps', 'com', 'freevpnproxy', 'unlimited'],
      { free: true },
    ],
  ])(
    'keeps the claim of "%s", which only begins like an own name',
    (title, ownNames, expected) => {
      expect(named(title, ownNames)).toEqual(expected);
    },
  );

  it.each<[string, string, string, Record<string, boolean>]>([
    [
      'Top Eleven Be a Soccer Manager',
      'Nordeus',
      'eu.nordeus.topeleven.android',
      { top: false },
    ],
    [
      'Best Fiends - Match 3 Puzzles',
      'Playtika',
      'com.Seriously.BestFiends',
      { best: false },
    ],
    [
      'Best Buy: Shop tech deals',
      'Best Buy Co., Inc',
      'com.bestbuy.android',
      { best: false },
    ],
    [
      'Free Fire: Fim de Ano Frifas',
      'Garena',
      'com.dts.freefireth',
      { free: false },
    ],
    ['Free Fire MAX', 'Garena', 'com.dts.freefiremax', {}],
    ['Free Fire MAX Battle', 'Garena', 'com.dts.freefiremax', { free: false }],
  ])('reads the real name in "%s"', (title, developer, packageId, expected) => {
    expect(named(title, ownNamesOf(developer, packageId))).toEqual(expected);
  });

  it('exempts only the claim word that opens the name', () => {
    expect(
      named('Best Buy Shop Best Filters', ['com', 'bestbuy', 'android']),
    ).toEqual({ best: true });
  });

  it('keeps the claims of a title the names do not name', () => {
    expect(named('Free VPN', ['Acme', 'com', 'acme', 'vpnapp'])).toEqual({
      free: true,
    });
    expect(named('Top', ['com', 'tophat'])).toEqual({ top: true });
  });

  it('exempts only the words of an own name, never a phrase or rank claim', () => {
    expect(
      policyClaims('Download Now', 'title', ['Download Now Studio']),
    ).toEqual([{ term: 'download now', claim: true }]);
    expect(policyClaims('#1 Puzzle', 'title', ['1 Puzzle Studio'])).toEqual([
      { term: '#1', claim: true },
    ]);
  });

  it('never exempts a title of several segments', () => {
    expect(named('Best Buy: Deals', ['Best Buy Deals'])).toEqual(
      claims('Best Buy: Deals', 'title'),
    );
  });

  it('never exempts a short description', () => {
    expect(named('Free Fire', ['com', 'freefire'], 'shortDescription')).toEqual(
      { free: false },
    );
  });
});

describe('offersFree', () => {
  it.each(['free qr scanner', 'qr scanner free', 'Free VPN', 'free to play'])(
    'reads "%s" as an offer',
    (keyword) => {
      expect(offersFree(keyword)).toBe(true);
    },
  );

  it.each([
    'ad free browser',
    'ad-free browser',
    'gluten free recipes',
    'free kick football',
    'freedom planner',
    'qr scanner',
  ])('reads no offer in "%s"', (keyword) => {
    expect(offersFree(keyword)).toBe(false);
  });

  it('reads no offer in the name of the app', () => {
    expect(offersFree('free fire', ['Garena', 'freefireth'])).toBe(false);
  });
});

describe('unprovableClaims', () => {
  it.each<[string, string[]]>([
    ['best vpn', ['best']],
    ['top games', ['top']],
    ['number one planner', ['number one']],
    ['#1 planner', ['#1']],
    ['# 1 planner', ['#1']],
    ['#  1 planner', ['#1']],
    ['number 1 puzzle', ['number 1']],
    ['no. 1 puzzle', ['no 1']],
    ['No 1 planner', ['no 1']],
    ['no1 vpn', ['no1']],
    ['number 1 3d scanner', ['number 1']],
    ['no 1 4k player', ['no 1']],
    ['number1 puzzle', ['number1']],
  ])('names the claim in "%s"', (keyword, claims) => {
    expect(unprovableClaims(keyword)).toEqual(claims);
  });

  it.each([
    'best friend quiz',
    'tank top designer',
    'mobile top up',
    'free vpn',
    'new recipes',
    'bestiary',
    'number 1 to 10 for kids',
    'number 1 10 kids',
    'count to number 1 100',
    'number 1-10 kids',
    'number 10 puzzle',
    'casino 1',
  ])('finds none in "%s"', (keyword) => {
    expect(unprovableClaims(keyword)).toEqual([]);
  });

  it('finds none in the name of the app', () => {
    expect(unprovableClaims('best buy', ['Best Buy'])).toEqual([]);
  });
});

describe('withoutClaims', () => {
  it.each([
    ['best puzzle games', 'puzzle games'],
    ['Free Puzzles', 'puzzles'],
    ['number one planner', 'planner'],
    ['#1 planner', 'planner'],
    ['no. 1 vpn', 'vpn'],
    ['no1 vpn', 'vpn'],
    ['number1 puzzle', 'puzzle'],
    ['best free vpn', 'vpn'],
    ['Best Friend quiz', 'Best Friend quiz'],
    ['sugar free recipes', 'sugar free recipes'],
    ['best app', ''],
    ['top 10 games', 'games'],
    ['best 5 vpn apps', 'vpn apps'],
    ['top 10', ''],
    ['top 2048 games', '2048 games'],
    ['free gluten free recipes', 'gluten free recipes'],
    ['gluten free recipes free', 'gluten free recipes'],
    ['the best free vpn', 'the vpn'],
    ['free #1 vpn', 'vpn'],
    ['free', ''],
    ['best friend best puzzle', 'best friend puzzle'],
    ['best best vpn', 'vpn'],
    ['best friend best puzzle best game', 'best friend puzzle game'],
    ['best puzzle best friend best game', 'puzzle best friend game'],
    ['free gluten free recipes free', 'gluten free recipes'],
  ])('leaves %s as %s', (keyword, rest) => {
    expect(withoutClaims(keyword)).toBe(rest);
  });

  it('keeps the name of the app whole', () => {
    expect(withoutClaims('best buy', ['Best Buy'])).toBe('best buy');
    expect(withoutClaims('best buy best deals', ['Best Buy'])).toBe(
      'best buy deals',
    );
  });
});
