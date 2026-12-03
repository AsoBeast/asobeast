import { pseudoMessages, type Locale } from "@asobeast/shared";
import alerts from "./en/alerts.json";
import mail from "./en/mail.json";

const ENGLISH = { alerts, mail };

type Catalog = typeof ENGLISH;

export type MessageNamespace = keyof Catalog;
export type MessageKey<N extends MessageNamespace> = keyof Catalog[N] & string;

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
