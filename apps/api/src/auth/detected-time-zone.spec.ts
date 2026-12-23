import cookieParser from 'cookie-parser';
import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from './auth.types';
import { detectedTimeZone } from './detected-time-zone';

type CookieRequest = Request & AuthenticatedRequest;

function requestWith(
  cookie: string | undefined,
  credential?: AuthenticatedRequest['credential'],
): CookieRequest {
  const request = { headers: { cookie }, credential } as CookieRequest;
  cookieParser()(request, {} as Response, () => undefined);
  return request;
}

describe('detectedTimeZone', () => {
  it.each([
    ['asobeast_tz=Europe%2FWarsaw', 'Europe/Warsaw'],
    ['a=1; asobeast_tz=UTC; b=2', 'UTC'],
    ['asobeast_tz=Asia%2FCalcutta', 'Asia/Kolkata'],
    ['asobeast_tz=europe%2Fwarsaw', 'Europe/Warsaw'],
    ['asobeast_tz=Mars%2FOlympus', null],
    ['asobeast_tz=%2B0200', null],
    ['asobeast_tz=', null],
    [`asobeast_tz=Europe%2F${'x'.repeat(80)}`, null],
    ['asobeast_tz=j%3A%5B%22a%2Fb%22%5D', null],
    ['asobeast_tz=j%3A%7B%22length%22%3A1%7D', null],
    ['asobeast_clock=24h', null],
    [undefined, null],
  ])('reads %s as %s', (cookie, expected) => {
    expect(detectedTimeZone(requestWith(cookie, 'session'))).toBe(expected);
  });

  it('reads the cookie of a request that has no session yet', () => {
    expect(detectedTimeZone(requestWith('asobeast_tz=UTC'))).toBe('UTC');
  });

  it('ignores the cookie beside an api token', () => {
    expect(
      detectedTimeZone(requestWith('asobeast_tz=UTC', 'token')),
    ).toBeNull();
  });

  it('answers null when no cookies were parsed', () => {
    expect(detectedTimeZone({} as CookieRequest)).toBeNull();
  });
});
