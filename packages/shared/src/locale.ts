export const LOCALES = ['en', 'en-XA'] as const;
export type Locale = (typeof LOCALES)[number];

export const RELEASED_LOCALES: readonly Locale[] = ['en'];
export const DEVELOPMENT_LOCALES: readonly Locale[] = ['en-XA'];
export const DEFAULT_LOCALE: Locale = 'en';

export const LOCALE_COOKIE = 'asobeast_locale';
export const LOCALE_HEADER = 'x-asobeast-locale';

export function resolveLocale(
  input: string | null | undefined,
  { development }: { development: boolean },
): Locale {
  const spoken = development
    ? [...RELEASED_LOCALES, ...DEVELOPMENT_LOCALES]
    : RELEASED_LOCALES;
  const wanted = input?.toLowerCase();
  return (
    spoken.find((locale) => locale.toLowerCase() === wanted) ?? DEFAULT_LOCALE
  );
}

const PSEUDO_LETTERS: ReadonlyMap<string, string> = new Map([
  ['a', 'á'],
  ['e', 'é'],
  ['i', 'í'],
  ['o', 'ó'],
  ['u', 'û'],
  ['n', 'ñ'],
  ['s', 'š'],
  ['t', 'ţ'],
  ['g', 'ğ'],
  ['p', 'þ'],
  ['S', 'Š'],
]);

const ESCAPED_APOSTROPHE = "''";
const QUOTED_SYNTAX = "'[{}<>#](?:[^']|'')*(?:'|$)";
const TAG = '</?[a-zA-Z][^<>]*>';
const ICU_TOKEN = new RegExp(
  `${ESCAPED_APOSTROPHE}|${QUOTED_SYNTAX}|${TAG}|[{}a-zA-Z]`,
  'g',
);

export function pseudoMessage(text: string): string {
  let depth = 0;
  const worded = text.replace(ICU_TOKEN, (token) => {
    if (token === '{') depth += 1;
    if (token === '}') depth -= 1;
    const insideArgument = depth % 2 === 1;
    return insideArgument ? token : (PSEUDO_LETTERS.get(token) ?? token);
  });
  return `[${worded}]`;
}

export interface MessageCatalog {
  readonly [key: string]: string | MessageCatalog;
}

const pseudoEntry = (
  entry: string | MessageCatalog,
): string | MessageCatalog =>
  typeof entry === 'string' ? pseudoMessage(entry) : pseudoMessages(entry);

export function pseudoMessages<T extends MessageCatalog>(messages: T): T {
  return Object.fromEntries(
    Object.entries(messages).map(([key, entry]) => [key, pseudoEntry(entry)]),
  ) as T;
}
