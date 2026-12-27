export const VIEWER_ZONE_COOKIE = 'asobeast_tz';

export const TIME_ZONE_MAX_CHARS = 64;
const UNKNOWN_ZONE = 'Etc/Unknown';

export function isValidTimeZone(
  value: string | undefined | null,
): value is string {
  if (!value || value.length > TIME_ZONE_MAX_CHARS || value === UNKNOWN_ZONE) {
    return false;
  }
  if (value.toUpperCase() !== 'UTC' && !value.includes('/')) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const CLOCK_FORMATS = ['12h', '24h'] as const;
export type ClockFormat = (typeof CLOCK_FORMATS)[number];

export function isClockFormat(value: unknown): value is ClockFormat {
  return CLOCK_FORMATS.some((format) => format === value);
}
