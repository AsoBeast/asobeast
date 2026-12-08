import { describe, expect, it } from 'vitest';
import {
  DEVELOPMENT_LOCALES,
  LOCALES,
  pseudoMessage,
  pseudoMessages,
  RELEASED_LOCALES,
  resolveLocale,
  SOURCE_LOCALE,
  speaksDevelopmentLocales,
  spokenLocale,
} from './locale';

describe('the locale lists', () => {
  it('releases english alone and writes its source in it', () => {
    expect(RELEASED_LOCALES).toEqual(['en']);
    expect(SOURCE_LOCALE).toBe('en');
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

describe('spokenLocale', () => {
  it.each([
    ['en', false, 'en'],
    ['EN', false, 'en'],
    ['en-XA', true, 'en-XA'],
    ['en-xa', true, 'en-XA'],
  ])('reads %j with development %j as %s', (input, development, locale) => {
    expect(spokenLocale(input, { development })).toBe(locale);
  });

  it.each([
    ['en-XA', false],
    ['xx', true],
    [' en-XA', true],
    ['__proto__', true],
    ['', true],
    [null, true],
    [undefined, true],
  ])('names no locale for %j with development %j', (input, development) => {
    expect(spokenLocale(input, { development })).toBeNull();
  });
});

describe('speaksDevelopmentLocales', () => {
  it.each([
    [{ NODE_ENV: 'development' }, true],
    [{ NODE_ENV: 'test' }, true],
    [{}, true],
    [{ NODE_ENV: 'production' }, false],
    [{ NODE_ENV: 'production', PSEUDO_LOCALE: 'true' }, true],
    [{ NODE_ENV: 'development', PSEUDO_LOCALE: 'false' }, false],
    [{ NODE_ENV: 'production', PSEUDO_LOCALE: '' }, false],
    [{ NODE_ENV: 'development', PSEUDO_LOCALE: 'yes' }, true],
    [{ NODE_ENV: 'production', PSEUDO_LOCALE: ' true ' }, true],
    [{ NODE_ENV: 'development', PSEUDO_LOCALE: ' false\n' }, false],
    [{ NODE_ENV: 'production', PSEUDO_LOCALE: '   ' }, false],
  ])('reads %j as %j', (env, spoken) => {
    expect(speaksDevelopmentLocales(env)).toBe(spoken);
  });
});

describe('pseudoMessage', () => {
  it.each([
    ['Sign out', '[Šíğñ óûţ one]'],
    ['', '[]'],
    ['#4', '[#4]'],
    ['Hello {name}', '[Hélló {name} on]'],
    [
      '{spent, number, ::percent} spent',
      '[{spent, number, ::percent} šþéñţ on]',
    ],
    [
      '{count, plural, one {# app} other {# apps}}',
      '[{count, plural, one {# áþþ} other {# áþþš}} on]',
    ],
    [
      '{store, select, play {{count, plural, other {# tips}}} other {tip}}',
      '[{store, select, play {{count, plural, other {# ţíþš}}} other {ţíþ}} on]',
    ],
    ['Read <guide>the guide</guide>', '[Réád <guide>ţhé ğûídé</guide> one]'],
    ["That's it, {name}", "[Tháţ'š íţ, {name} one]"],
    ["Type '{'{name}'}' to pin", "[Tyþé '{'{name}'}' ţó þíñ one]"],
    ["It''s '{it''s}' up", "[Iţ''š '{it''s}' ûþ on]"],
    [
      "''{count, plural, other {tip}}''",
      "[''{count, plural, other {ţíþ}}'' o]",
    ],
  ])('words %j as %j', (text, pseudo) => {
    expect(pseudoMessage(text)).toBe(pseudo);
  });

  it.each([
    [
      '{store, select, play {Visitors rose} other {Impressions rose today}}',
      '[{store, select, play {Víšíţórš róšé} other {Imþréššíóñš róšé ţódáy}} one tw]',
    ],
    [
      'Up {scope, select, market {in {count, plural, one {one market} other {a few markets}}} other {}}',
      '[Uþ {scope, select, market {íñ {count, plural, one {óñé márkéţ} other {á féw márkéţš}}} other {}} one t]',
    ],
  ])('pads %j by its longest wording alone', (text, pseudo) => {
    expect(pseudoMessage(text)).toBe(pseudo);
  });

  it.each(['}', 'a}b', '{a', '{a, select, b {c'])(
    'words the unbalanced %j without failing',
    (text) => {
      expect(pseudoMessage(text)).toMatch(/^\[.*\]$/);
    },
  );

  it('pads a long message with whole words that wrap', () => {
    const pseudo = pseudoMessage('a'.repeat(200));

    expect(pseudo).toHaveLength(2 + 200 + 1 + 60);
    expect(pseudo).toMatch(/ one two three four .* ten one two/);
  });
});

describe('pseudoMessages', () => {
  it('words every message of a nested catalog and keeps its keys', () => {
    expect(pseudoMessages({ a: { b: 'at' }, up: 'up' })).toEqual({
      a: { b: '[áţ o]' },
      up: '[ûþ o]',
    });
  });

  it('leaves the catalog it was given alone', () => {
    const catalog = { a: 'at' };
    pseudoMessages(catalog);
    expect(catalog).toEqual({ a: 'at' });
  });
});
