import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCALE,
  DEVELOPMENT_LOCALES,
  LOCALES,
  pseudoMessage,
  pseudoMessages,
  RELEASED_LOCALES,
  resolveLocale,
} from './locale';

describe('the locale lists', () => {
  it('releases english alone and speaks it by default', () => {
    expect(RELEASED_LOCALES).toEqual(['en']);
    expect(DEFAULT_LOCALE).toBe('en');
  });

  it('keeps the pseudo locale in development', () => {
    expect(DEVELOPMENT_LOCALES).toEqual(['en-XA']);
    expect(LOCALES).toEqual([...RELEASED_LOCALES, ...DEVELOPMENT_LOCALES]);
  });
});

describe('resolveLocale', () => {
  it.each([
    ['en', false, 'en'],
    ['en-XA', true, 'en-XA'],
    ['en-xa', true, 'en-XA'],
    ['en-XA', false, 'en'],
    ['xx', true, 'en'],
    ['EN', false, 'en'],
    [' en-XA', true, 'en'],
    ['__proto__', true, 'en'],
    ['', true, 'en'],
    [null, true, 'en'],
    [undefined, true, 'en'],
  ])('reads %j with development %j as %s', (input, development, locale) => {
    expect(resolveLocale(input, { development })).toBe(locale);
  });
});

describe('pseudoMessage', () => {
  it.each([
    ['Sign out', '[Šíğñ óûţ]'],
    ['', '[]'],
    ['Hello {name}', '[Hélló {name}]'],
    ['{spent, number, ::percent} spent', '[{spent, number, ::percent} šþéñţ]'],
    [
      '{count, plural, one {# app} other {# apps}}',
      '[{count, plural, one {# áþþ} other {# áþþš}}]',
    ],
    [
      '{store, select, play {{count, plural, other {# tips}}} other {tip}}',
      '[{store, select, play {{count, plural, other {# ţíþš}}} other {ţíþ}}]',
    ],
    ['Read <guide>the guide</guide>', '[Réád <guide>ţhé ğûídé</guide>]'],
    ["That's it, {name}", "[Tháţ'š íţ, {name}]"],
    ["Type '{'{name}'}' to pin", "[Tyþé '{'{name}'}' ţó þíñ]"],
    ["It''s '{it''s}' up", "[Iţ''š '{it''s}' ûþ]"],
    ["''{count, plural, other {tip}}''", "[''{count, plural, other {ţíþ}}'']"],
  ])('words %j as %j', (text, pseudo) => {
    expect(pseudoMessage(text)).toBe(pseudo);
  });
});

describe('pseudoMessages', () => {
  it('words every message of a nested catalog and keeps its keys', () => {
    expect(pseudoMessages({ a: { b: 'at' }, up: 'up' })).toEqual({
      a: { b: '[áţ]' },
      up: '[ûþ]',
    });
  });

  it('leaves the catalog it was given alone', () => {
    const catalog = { a: 'at' };
    pseudoMessages(catalog);
    expect(catalog).toEqual({ a: 'at' });
  });
});
