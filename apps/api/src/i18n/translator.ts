import {
  catalogOf,
  type MessageKey,
  type MessageNamespace,
  type MessageValues,
} from '@asobeast/messages';
import { SOURCE_LOCALE, type Locale } from '@asobeast/shared';
import { IntlMessageFormat } from 'intl-messageformat';

type ValuesOf<
  N extends MessageNamespace,
  K extends MessageKey<N>,
> = keyof MessageValues<N, K> extends never
  ? []
  : [values: MessageValues<N, K>];

export type Translate<N extends MessageNamespace> = <K extends MessageKey<N>>(
  key: K,
  ...values: ValuesOf<N, K>
) => string;

export type ReportFailure = (message: string) => void;

type Values = Readonly<Record<string, string | number>>;

const PLAIN_TEXT = { ignoreTag: true };

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export class MissingMessageError extends Error {
  constructor(key: string) {
    super(`No catalog holds the message ${key}`);
    this.name = MissingMessageError.name;
  }
}

export class Translator {
  private readonly formats = new Map<string, IntlMessageFormat>();
  private readonly reported = new Set<string>();

  constructor(
    private readonly reportFailure: ReportFailure = (message) =>
      console.error(message),
  ) {}

  bind<N extends MessageNamespace>(locale: Locale, namespace: N): Translate<N> {
    return (key, ...[values]) => this.word(locale, namespace, key, values);
  }

  format<N extends MessageNamespace, K extends MessageKey<N>>(
    locale: Locale,
    namespace: N,
    key: K,
    ...[values]: ValuesOf<N, K>
  ): string {
    return this.word(locale, namespace, key, values);
  }

  private word(
    locale: Locale,
    namespace: MessageNamespace,
    key: string,
    values?: Values,
  ): string {
    try {
      return this.wordIn(locale, namespace, key, values);
    } catch (error) {
      if (locale === SOURCE_LOCALE) throw error;
      this.report(`${locale} ${namespace}.${key}`, error);
      return this.wordIn(SOURCE_LOCALE, namespace, key, values);
    }
  }

  private wordIn(
    locale: Locale,
    namespace: MessageNamespace,
    key: string,
    values?: Values,
  ): string {
    return String(this.formatOf(locale, namespace, key).format(values));
  }

  private report(message: string, error: unknown): void {
    if (this.reported.has(message)) return;
    this.reported.add(message);
    this.reportFailure(
      `Worded in English because ${message} failed: ${reasonOf(error)}`,
    );
  }

  private formatOf(
    locale: Locale,
    namespace: MessageNamespace,
    key: string,
  ): IntlMessageFormat {
    const id = `${locale}.${namespace}.${key}`;
    const known = this.formats.get(id);
    if (known) return known;
    const message: string | undefined = catalogOf(locale, namespace)[key];
    if (message === undefined) {
      throw new MissingMessageError(`${namespace}.${key}`);
    }
    const format = new IntlMessageFormat(
      message,
      locale,
      undefined,
      PLAIN_TEXT,
    );
    this.formats.set(id, format);
    return format;
  }
}
