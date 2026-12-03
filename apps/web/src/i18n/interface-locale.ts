import { resolveLocale, type Locale } from "@asobeast/shared";

export const interfaceLocale = (cookie: string | undefined): Locale =>
  resolveLocale(cookie, {
    development: process.env.NODE_ENV !== "production",
  });
