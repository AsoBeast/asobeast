import { describe, expect, it } from 'vitest';
import {
  namesTheApp,
  opensWithOwnName,
  OWN_NAME_PREFIX_MIN_CHARS,
  ownNamesOf,
} from './own-names';

describe('ownNamesOf', () => {
  it('answers the developer and each segment of the package', () => {
    expect(ownNamesOf('Garena', 'com.dts.freefireth')).toEqual([
      'Garena',
      'com',
      'dts',
      'freefireth',
    ]);
    expect(ownNamesOf(null, 'com.zillow')).toEqual(['com', 'zillow']);
    expect(ownNamesOf('  ', 'a..b')).toEqual(['a', 'b']);
  });
});

describe('namesTheApp', () => {
  it.each<[string, string[], boolean]>([
    ['Free Fire', ['Garena', 'com', 'dts', 'freefireth'], true],
    ['Best Buy', ['Best Buy Co., Inc.', 'com', 'bestbuy', 'android'], true],
    ['Top Hat', ['com', 'tophat'], true],
    ['Free', ['com', 'free'], true],
    ['Top', ['com', 'tophat'], false],
    ['Free Music', ['com', 'freemusic', 'player'], true],
    ['Free VPN', ['Acme', 'com', 'acme', 'vpnapp'], false],
    ['Zillo', ['com', 'zillow'], true],
    ['Music', ['com', 'freemusic'], false],
    ['Free Fire', [], false],
    ['', ['x'], false],
  ])('reads "%s" with %j as %s', (title, ownNames, named) => {
    expect(namesTheApp(title, ownNames)).toBe(named);
  });

  it('needs five characters before a name only begins an own name', () => {
    expect(OWN_NAME_PREFIX_MIN_CHARS).toBe(5);
  });
});

describe('opensWithOwnName', () => {
  it.each<[string, string[], boolean]>([
    ['Best Buy Deals', ['com', 'bestbuy'], true],
    ['Free Fire MAX Battle', ['com', 'freefiremax'], true],
    ['Best Buy', ['Best Buy'], true],
    ['Best Buy Deals', ['com', 'bestbuyonline'], false],
    ['Deals at Best Buy', ['com', 'bestbuy'], false],
    ['Best Buy Deals', ['com', 'best'], false],
    ['Best', ['best'], false],
    ['Best Buy', [], false],
    ['', [''], false],
  ])('reads "%s" with %j as %s', (title, ownNames, named) => {
    expect(opensWithOwnName(title, ownNames)).toBe(named);
  });
});
