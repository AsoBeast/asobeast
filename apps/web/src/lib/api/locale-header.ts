import { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALE_HEADER } from "@asobeast/shared";
import { interfaceLocale } from "@/i18n/interface-locale";
import { readCookieValue } from "@/lib/cookie-value";

export function localeHeader(
  cookieHeader: string | null,
  authorization: string | null,
): Record<string, string> {
  if (authorization) return {};
  const locale = interfaceLocale(
    readCookieValue(cookieHeader ?? "", LOCALE_COOKIE),
  );
  return locale === DEFAULT_LOCALE ? {} : { [LOCALE_HEADER]: locale };
}
