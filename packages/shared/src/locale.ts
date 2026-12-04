export const LOCALES = ['en', 'en-XA'] as const;
export type Locale = (typeof LOCALES)[number];

export const RELEASED_LOCALES: readonly Locale[] = ['en'];
export const DEVELOPMENT_LOCALES: readonly Locale[] = ['en-XA'];
export const SOURCE_LOCALE: Locale = 'en';

export const LOCALE_COOKIE = 'asobeast_locale';
export const LOCALE_HEADER = 'x-asobeast-locale';

export interface SpokenLocales {
  development: boolean;
}

export function speaksDevelopmentLocales(env: {
  NODE_ENV?: string;
  PSEUDO_LOCALE?: string;
}): boolean {
  const asked = env.PSEUDO_LOCALE?.trim();
  if (asked === 'true') return true;
  if (asked === 'false') return false;
  return env.NODE_ENV !== 'production';
}

export function spokenLocale(
  input: string | null | undefined,
  { development }: SpokenLocales,
): Locale | null {
  const spoken = development
    ? [...RELEASED_LOCALES, ...DEVELOPMENT_LOCALES]
    : RELEASED_LOCALES;
  const wanted = input?.toLowerCase();
  return spoken.find((locale) => locale.toLowerCase() === wanted) ?? null;
}

export function resolveLocale(
  input: string | null | undefined,
  spoken: SpokenLocales,
): Locale {
  return spokenLocale(input, spoken) ?? SOURCE_LOCALE;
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

const LETTER = /^[a-zA-Z]$/;
const PADDING_WORDS = 'one two three four five six seven eight nine ten ';
const PADDED_TENTHS = 3;

function paddingFor(letters: number): string {
  const length = Math.ceil((letters * PADDED_TENTHS) / 10);
  const words = PADDING_WORDS.repeat(Math.ceil(length / PADDING_WORDS.length));
  const padding = words.slice(0, length).trimEnd();
  return padding ? ` ${padding}` : '';
}

class WordingLength {
  private readonly letters = [0];
  private readonly longest: number[] = [];

  get insideArgument(): boolean {
    return this.longest.length === this.letters.length;
  }

  get total(): number {
    return this.letters[0];
  }

  open(): void {
    (this.insideArgument ? this.letters : this.longest).push(0);
  }

  close(): void {
    if (this.insideArgument) {
      this.add(this.longest.pop() ?? 0);
      return;
    }
    if (this.letters.length === 1) return;
    const option = this.letters.pop() ?? 0;
    const argument = this.longest.length - 1;
    this.longest[argument] = Math.max(this.longest[argument], option);
  }

  add(letters: number): void {
    this.letters[this.letters.length - 1] += letters;
  }
}

export function pseudoMessage(text: string): string {
  const length = new WordingLength();
  const worded = text.replace(ICU_TOKEN, (token) => {
    if (token === '{') length.open();
    if (token === '}') length.close();
    if (length.insideArgument) return token;
    if (LETTER.test(token)) length.add(1);
    return PSEUDO_LETTERS.get(token) ?? token;
  });
  return `[${worded}${paddingFor(length.total)}]`;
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
