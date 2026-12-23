import { addressTrackerOf } from './request-tracker';
import { visitorAddressOf } from './visitor-address';

describe('visitorAddressOf', () => {
  it('names a public IPv4 address', () => {
    expect(visitorAddressOf({ ip: '203.0.113.7' })).toBe('ip:203.0.113.7');
  });

  it('names a public IPv4 address carried inside IPv6', () => {
    expect(visitorAddressOf({ ip: '::ffff:203.0.113.7' })).toBe(
      'ip:203.0.113.7',
    );
  });

  it('names the subnet of a public IPv6 address, as the throttle does', () => {
    const request = { ip: '2001:db8:4a1:7::25' };

    expect(visitorAddressOf(request)).toBe(addressTrackerOf(request));
    expect(visitorAddressOf(request)).toBe(
      visitorAddressOf({ ip: '2001:db8:4a1:7:ffff::1' }),
    );
  });

  it.each([
    '::ffff:172.18.0.5',
    '::ffff:ac12:5',
    '172.18.0.5',
    '10.1.2.3',
    '192.168.1.9',
    '127.0.0.1',
    '::1',
    '169.254.1.1',
    '100.64.0.1',
    'fd00::1',
    'fe80::1',
    'fe80::1%eth0',
    'unknown',
    '203.0.113.7, 10.0.0.1',
    '',
    undefined,
  ])('counts nobody for %s', (ip) => {
    expect(visitorAddressOf({ ip })).toBeNull();
  });
});
