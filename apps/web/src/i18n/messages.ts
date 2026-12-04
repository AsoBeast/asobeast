import {
  DEVELOPMENT_LOCALES,
  pseudoMessages,
  SOURCE_LOCALE,
  type Locale,
  type MessageCatalog,
} from "@asobeast/shared";
import { ENGLISH, type WebMessages } from "./english";

export type LoadCatalog = (
  locale: Locale,
  namespace: string,
) => Promise<MessageCatalog>;

export const importCatalog: LoadCatalog = async (locale, namespace) => {
  try {
    const file: { default: MessageCatalog } = await import(
      `../../messages/${locale}/${namespace}.json`
    );
    return file.default;
  } catch {
    return {};
  }
};

export function overEnglish<T extends MessageCatalog>(
  english: T,
  translated: MessageCatalog,
): T {
  const worded = Object.entries(english).map(([key, source]) => {
    const entry = translated[key];
    if (typeof source === "string") {
      return [key, typeof entry === "string" ? entry : source];
    }
    return [key, overEnglish(source, typeof entry === "object" ? entry : {})];
  });
  return Object.fromEntries(worded) as T;
}

export async function messagesOf(
  locale: Locale,
  load: LoadCatalog = importCatalog,
): Promise<WebMessages> {
  if (locale === SOURCE_LOCALE) return ENGLISH;
  if (DEVELOPMENT_LOCALES.includes(locale)) return pseudoMessages(ENGLISH);
  const worded = await Promise.all(
    Object.entries(ENGLISH).map(async ([namespace, english]) => [
      namespace,
      overEnglish(english, await load(locale, namespace)),
    ]),
  );
  return Object.fromEntries(worded) as WebMessages;
}
