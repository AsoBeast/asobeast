import {
  resolveLocale,
  speaksDevelopmentLocales,
  spokenLocale,
  type Locale,
  type SpokenLocales,
} from "@asobeast/shared";

const spoken = (): SpokenLocales => ({
  development: speaksDevelopmentLocales({
    NODE_ENV: process.env.NODE_ENV,
    PSEUDO_LOCALE: process.env.PSEUDO_LOCALE,
  }),
});

export const chosenLocale = (cookie: string | undefined): Locale | null =>
  spokenLocale(cookie, spoken());

export const interfaceLocale = (cookie: string | undefined): Locale =>
  resolveLocale(cookie, spoken());
