import { LOCALE_COOKIE, LOCALE_HEADER } from "@asobeast/shared";
import { chosenLocale } from "@/i18n/interface-locale";
import { readCookieValue } from "@/lib/cookie-value";

export function localeHeader(
  cookieHeader: string | null,
  authorization: string | null,
): Record<string, string> {
  if (authorization) return {};
  const locale = chosenLocale(
    readCookieValue(cookieHeader ?? "", LOCALE_COOKIE),
  );
  return locale ? { [LOCALE_HEADER]: locale } : {};
}
