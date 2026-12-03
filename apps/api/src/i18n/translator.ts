import {
  catalogOf,
  type MessageKey,
  type MessageNamespace,
} from '@asobeast/messages';
import type { Locale } from '@asobeast/shared';
import { Injectable } from '@nestjs/common';
import { IntlMessageFormat } from 'intl-messageformat';

export type MessageValues = Record<string, string | number>;

export type Translate<N extends MessageNamespace> = (
  key: MessageKey<N>,
  values?: MessageValues,
) => string;

export class MissingMessageError extends Error {
  constructor(key: string) {
    super(`No catalog holds the message ${key}`);
    this.name = MissingMessageError.name;
  }
}

@Injectable()
export class Translator {
  private readonly formats = new Map<string, IntlMessageFormat>();

  bind<N extends MessageNamespace>(locale: Locale, namespace: N): Translate<N> {
    return (key, values) => this.format(locale, namespace, key, values);
  }

  format<N extends MessageNamespace>(
    locale: Locale,
    namespace: N,
    key: MessageKey<N>,
    values?: MessageValues,
  ): string {
    return String(this.formatOf(locale, namespace, key).format(values));
  }

  private formatOf<N extends MessageNamespace>(
    locale: Locale,
    namespace: N,
    key: MessageKey<N>,
  ): IntlMessageFormat {
    const id = `${locale}.${namespace}.${key}`;
    const known = this.formats.get(id);
    if (known) return known;
    const message: string | undefined = catalogOf(locale, namespace)[key];
    if (message === undefined) {
      throw new MissingMessageError(`${namespace}.${key}`);
    }
    const format = new IntlMessageFormat(message, locale);
    this.formats.set(id, format);
    return format;
  }
}
