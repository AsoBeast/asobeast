import { pseudoMessages, type Locale } from "@asobeast/shared";
import * as english from "./en";
import type { MESSAGE_ARGUMENTS } from "./message-arguments";

type Arguments = typeof MESSAGE_ARGUMENTS;

export type MessageNamespace = keyof Arguments;
export type MessageKey<N extends MessageNamespace> = keyof Arguments[N] &
  string;

type ValueOf<Kind> = Kind extends "number" ? number : string | number;

export type MessageValues<
  N extends MessageNamespace,
  K extends MessageKey<N>,
> = { readonly [A in keyof Arguments[N][K]]: ValueOf<Arguments[N][K][A]> };

type Catalog = Record<MessageNamespace, Readonly<Record<string, string>>>;

export const ENGLISH: Catalog = { ...english };

const CATALOGS: Record<Locale, Catalog> = {
  en: ENGLISH,
  "en-XA": pseudoMessages(ENGLISH),
};

export function catalogOf(
  locale: Locale,
  namespace: MessageNamespace,
): Readonly<Record<string, string>> {
  return CATALOGS[locale][namespace];
}
