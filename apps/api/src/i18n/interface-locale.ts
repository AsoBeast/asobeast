import { resolveLocale, type Locale } from '@asobeast/shared';

export function interfaceLocale(
  chosen: string | null | undefined,
  development = process.env.NODE_ENV !== 'production',
): Locale {
  return resolveLocale(chosen, { development });
}
