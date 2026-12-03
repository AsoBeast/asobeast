import {
  resolveLocale,
  speaksDevelopmentLocales,
  spokenLocale,
  type Locale,
} from '@asobeast/shared';

const speaksDevelopment = (): boolean => speaksDevelopmentLocales(process.env);

export function chosenLocale(
  chosen: string | null | undefined,
  development = speaksDevelopment(),
): Locale | null {
  return spokenLocale(chosen, { development });
}

export function interfaceLocale(
  chosen: string | null | undefined,
  development = speaksDevelopment(),
): Locale {
  return resolveLocale(chosen, { development });
}
