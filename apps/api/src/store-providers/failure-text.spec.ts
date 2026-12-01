import { withoutAddresses } from './failure-text';

describe('withoutAddresses', () => {
  it('replaces every web address and keeps the words around it', () => {
    expect(
      withoutAddresses(
        'HttpError: Network request to https://play.google.com/store/apps/details?id=com.asobeast.qa.consent&gl=us failed',
      ),
    ).toBe('HttpError: Network request to address failed');
  });

  it('replaces two addresses and a plain http one', () => {
    expect(
      withoutAddresses('from http://a.test/x?q=403 to https://b.test/y'),
    ).toBe('from address to address');
  });

  it('reads an address whatever the case of its scheme', () => {
    expect(withoutAddresses('to HTTPS://b.test/captcha failed')).toBe(
      'to address failed',
    );
  });

  it('leaves a message without an address as it is', () => {
    expect(
      withoutAddresses('BlockedError: Blocked by Google Play (consent wall)'),
    ).toBe('BlockedError: Blocked by Google Play (consent wall)');
  });

  it('leaves a host without a scheme as it is', () => {
    expect(withoutAddresses('getaddrinfo ENOTFOUND consent.google.com')).toBe(
      'getaddrinfo ENOTFOUND consent.google.com',
    );
  });
});
