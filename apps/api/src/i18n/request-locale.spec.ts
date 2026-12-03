import { LOCALE_HEADER } from '@asobeast/shared';
import type { Request } from 'express';
import type { AuthCredential, AuthenticatedRequest } from '../auth/auth.types';
import { requestLocale, signUpLocale } from './request-locale';

const requestOf = (credential?: AuthCredential, locale?: string) =>
  ({
    credential,
    get: (name: string) => (name === LOCALE_HEADER ? locale : undefined),
  }) as Request & AuthenticatedRequest;

describe('requestLocale', () => {
  it('answers the locale a session asks for', () => {
    expect(requestLocale(requestOf('session', 'en-XA'), true)).toBe('en-XA');
  });

  it.each<[string, AuthCredential | undefined, string | undefined, boolean]>([
    ['a token', 'token', 'en-XA', true],
    ['a request without a credential', undefined, 'en-XA', true],
    ['an unreleased locale', 'session', 'zh-CN', true],
    ['no header', 'session', undefined, true],
    ['a development locale in production', 'session', 'en-XA', false],
  ])('answers English for %s', (_case, credential, locale, development) => {
    expect(requestLocale(requestOf(credential, locale), development)).toBe(
      'en',
    );
  });
});

describe('signUpLocale', () => {
  const visitorOf = (headers: Record<string, string>) =>
    ({ get: (name: string) => headers[name] }) as Request;

  it('answers the locale a visitor asks for', () => {
    expect(signUpLocale(visitorOf({ [LOCALE_HEADER]: 'en-XA' }), true)).toBe(
      'en-XA',
    );
  });

  it.each<[string, Record<string, string>, boolean]>([
    [
      'a request that carries a token',
      { [LOCALE_HEADER]: 'en-XA', authorization: 'Bearer asob_script' },
      true,
    ],
    ['an unreleased locale', { [LOCALE_HEADER]: 'zh-CN' }, true],
    ['the default locale', { [LOCALE_HEADER]: 'en' }, true],
    ['no header', {}, true],
    ['a development locale in production', { [LOCALE_HEADER]: 'en-XA' }, false],
  ])('answers none for %s', (_case, headers, development) => {
    expect(signUpLocale(visitorOf(headers), development)).toBeNull();
  });
});
