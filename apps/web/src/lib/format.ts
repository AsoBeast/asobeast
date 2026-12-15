import {
  type ClockFormat,
  CURRENCY_PATTERN,
  formatRankPosition,
  type PlanLimit,
  type Store,
} from "@asobeast/shared";
import { tzOffset } from "@date-fns/tz";
import { cachedIn } from "./bounded-cache";
import { COUNTRY_NAMES } from "./country-names";

const numberFormatter = new Intl.NumberFormat("en-US");
const measureFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 1,
});
export const MEASURE_DIGITS = 1;

const fixedMeasureFormatter = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: MEASURE_DIGITS,
  maximumFractionDigits: MEASURE_DIGITS,
  signDisplay: "negative",
});
const compactFormatter = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const dateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
});
const dayMonthFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});
const monthFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});
const bareAmountFormatter = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const currencyFormatters = new Map<string, Intl.NumberFormat>();
const WHOLE_CURRENCIES = new Set([
  "AFN",
  "ALL",
  "BIF",
  "BYR",
  "CLP",
  "COP",
  "DJF",
  "GNF",
  "HUF",
  "IDR",
  "IQD",
  "IRR",
  "ISK",
  "JPY",
  "KMF",
  "KPW",
  "KRW",
  "LAK",
  "LBP",
  "MGA",
  "MMK",
  "PKR",
  "PYG",
  "RSD",
  "RWF",
  "SLL",
  "SOS",
  "SYP",
  "UGX",
  "UYI",
  "VND",
  "VUV",
  "XAF",
  "XOF",
  "XPF",
  "YER",
]);
const THOUSANDTHS_CURRENCIES = new Set([
  "BHD",
  "JOD",
  "KWD",
  "LYD",
  "OMR",
  "TND",
]);
const relativeTimeFormatter = new Intl.RelativeTimeFormat("en-US", {
  numeric: "auto",
});
const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000_000],
  ["month", 2_592_000_000],
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

const STORE_LABELS: Record<Store, string> = {
  APP_STORE: "App Store",
  GOOGLE_PLAY: "Google Play",
};

const STORE_SHORT_LABELS: Record<Store, string> = {
  APP_STORE: "iOS",
  GOOGLE_PLAY: "Play",
};

const countryNames: ReadonlyMap<string, string> = new Map(
  Object.entries(COUNTRY_NAMES),
);

export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

export function pluralize(
  count: number,
  singular: string,
  plural = `${singular}s`,
): string {
  return `${numberFormatter.format(count)} ${count === 1 ? singular : plural}`;
}

export function formatPlanLimit(value: PlanLimit): string {
  return value === null ? "Unlimited" : numberFormatter.format(value);
}

export function formatList(values: readonly string[]): string {
  if (values.length <= 2) return values.join(" and ");
  return `${values.slice(0, -1).join(", ")}, and ${values.at(-1)}`;
}

export function formatMeasure(value: number): string {
  return measureFormatter.format(value);
}

export function formatMeasureFixed(value: number): string {
  return fixedMeasureFormatter.format(value);
}

const roundingFormatters = new Map<number, Intl.NumberFormat>();

function roundingFormatter(digits: number): Intl.NumberFormat {
  const cached = roundingFormatters.get(digits);
  if (cached) return cached;
  const formatter = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: false,
  });
  roundingFormatters.set(digits, formatter);
  return formatter;
}

export function roundAsShown(value: number, digits: number): number {
  return Number(roundingFormatter(digits).format(value));
}

const isWholeMeasure = (value: number): boolean =>
  formatMeasureFixed(value).endsWith(".0");

export function formatMeasurePair(
  before: number,
  after: number,
): [string, string] {
  const format =
    isWholeMeasure(before) && isWholeMeasure(after)
      ? formatMeasure
      : formatMeasureFixed;
  return [format(before), format(after)];
}

export function formatCompact(value: number): string {
  return compactFormatter.format(value);
}

export function formatRating(value: number): string {
  return value.toFixed(1);
}

function fractionDigits(currency: string): number {
  if (WHOLE_CURRENCIES.has(currency)) return 0;
  return THOUSANDTHS_CURRENCIES.has(currency) ? 3 : 2;
}

function currencyFormatter(currency: string): Intl.NumberFormat {
  const known = currencyFormatters.get(currency);
  if (known) return known;
  const digits = fractionDigits(currency);
  const created = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  currencyFormatters.set(currency, created);
  return created;
}

export function formatUsd(value: number): string {
  return currencyFormatter("USD").format(value);
}

export function formatPrice(value: number, currency?: string | null): string {
  if (value === 0) return "Free";
  return currency != null && CURRENCY_PATTERN.test(currency)
    ? currencyFormatter(currency).format(value)
    : bareAmountFormatter.format(value);
}

export const NO_TIME = "—";
export const NO_DAY = "";

function instantOf(value: string | number | Date | null): Date | null {
  if (value === null || value === "") return null;
  const instant = new Date(value);
  return Number.isNaN(instant.getTime()) ? null : instant;
}

function formatInstant(
  value: string | null,
  formatter: Intl.DateTimeFormat,
): string {
  const instant = instantOf(value);
  return instant ? formatter.format(instant) : NO_TIME;
}

const UTC_DAY = /^\d{4}-\d{2}-\d{2}$/;

function dayOf(value: string | null): Date | null {
  if (value === null || !UTC_DAY.test(value)) return null;
  const midnight = instantOf(`${value}T00:00:00.000Z`);
  return midnight?.toISOString().startsWith(value) ? midnight : null;
}

function formatUtcDay(
  value: string | null,
  formatter: Intl.DateTimeFormat,
): string {
  const day = dayOf(value);
  return day ? formatter.format(day) : NO_TIME;
}

export function formatDay(day: string | null): string {
  return formatUtcDay(day, dateFormatter);
}

export function formatDayMonth(day: string): string {
  return formatUtcDay(day, dayMonthFormatter);
}

export function formatMonth(value: string): string {
  return formatInstant(value, monthFormatter);
}

export const TWELVE_HOUR: ClockFormat = "12h";
export const TWENTY_FOUR_HOUR: ClockFormat = "24h";

function formatClock(instant: Date, clock: ClockFormat): string {
  const hours = instant.getUTCHours();
  const minutes = String(instant.getUTCMinutes()).padStart(2, "0");
  if (clock === TWENTY_FOUR_HOUR) {
    return `${String(hours).padStart(2, "0")}:${minutes}`;
  }
  return `${hours % 12 || 12}:${minutes} ${hours < 12 ? "AM" : "PM"}`;
}

const MINUTE_MS = 60_000;
const ZONE_SPELLING_LIMIT = 256;
const engineZones = new Map<string, string>();

function engineZone(zone: string): string {
  return cachedIn(engineZones, zone, ZONE_SPELLING_LIMIT, () => {
    try {
      return new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
      }).resolvedOptions().timeZone;
    } catch {
      return "UTC";
    }
  });
}

function wallClockIn(
  instant: Date,
  zone: string,
): { wall: Date; offset: number } {
  const offset = tzOffset(engineZone(zone), instant);
  return {
    wall: new Date(instant.getTime() + offset * MINUTE_MS),
    offset: Math.round(offset),
  };
}

function formatMomentWith(
  value: string | number | Date | null,
  zone: string,
  format: (wall: Date, offset: number) => string,
  unreadable: string = NO_TIME,
): string {
  const instant = instantOf(value);
  if (!instant) return unreadable;
  const { wall, offset } = wallClockIn(instant, zone);
  return format(wall, offset);
}

function offsetLabel(minutes: number): string {
  if (minutes === 0) return "UTC";
  const size = Math.abs(minutes);
  const rest = size % 60;
  const hours = Math.floor(size / 60);
  return `UTC${minutes < 0 ? "-" : "+"}${hours}${rest ? `:${String(rest).padStart(2, "0")}` : ""}`;
}

export function formatZoneOffset(zone: string, at: Date): string {
  const offset = tzOffset(zone, at);
  return Number.isFinite(offset) ? offsetLabel(Math.round(offset)) : "";
}

export function formatMoment(
  value: string,
  zone: string,
  clock: ClockFormat,
): string {
  return formatMomentWith(
    value,
    zone,
    (wall, offset) =>
      `${dateFormatter.format(wall)}, ${formatClock(wall, clock)} ${offsetLabel(offset)}`,
  );
}

export function formatMomentDate(
  value: string | Date | null,
  zone: string,
): string {
  return formatMomentWith(value, zone, (wall) => dateFormatter.format(wall));
}

export function formatMomentDayMonth(value: string, zone: string): string {
  return formatMomentWith(value, zone, (wall) =>
    dayMonthFormatter.format(wall),
  );
}

export function formatMomentClock(
  value: string,
  zone: string,
  clock: ClockFormat,
): string {
  return formatMomentWith(value, zone, (wall) => formatClock(wall, clock));
}

export function momentDay(value: string | number, zone: string): string {
  return formatMomentWith(
    value,
    zone,
    (wall) => wall.toISOString().slice(0, 10),
    NO_DAY,
  );
}

export function zoneDayStart(day: string, zone: string): string {
  const midnight = Date.parse(`${day}T00:00:00.000Z`);
  const engine = engineZone(zone);
  const offsetAt = (instant: number) =>
    tzOffset(engine, new Date(instant)) * MINUTE_MS;
  const guess = midnight - offsetAt(midnight - offsetAt(midnight));
  return new Date(midnight - offsetAt(guess)).toISOString();
}

export function formatUtcDateTime(value: string, clock: ClockFormat): string {
  return formatMoment(value, "UTC", clock);
}

export function formatUtcMomentDate(value: string | null): string {
  return formatMomentDate(value, "UTC");
}

export function formatUtcClock(value: string): string {
  return formatMomentWith(
    value,
    "UTC",
    (wall) => `${formatClock(wall, TWELVE_HOUR)} UTC`,
  );
}

export function formatRelativeTime(value: string, now: number): string {
  const instant = instantOf(value);
  if (!instant) return NO_TIME;
  const diff = instant.getTime() - now;
  const magnitude = Math.abs(diff);
  for (const [unit, ms] of RELATIVE_UNITS) {
    if (magnitude >= ms) {
      return relativeTimeFormatter.format(Math.round(diff / ms), unit);
    }
  }
  return relativeTimeFormatter.format(Math.round(diff / 1000), "second");
}

export function formatCategoryPosition(value: number | null): string {
  return formatRankPosition(value);
}

export function storeLabel(store: Store): string {
  return STORE_LABELS[store];
}

export function storeShortLabel(store: Store): string {
  return STORE_SHORT_LABELS[store];
}

export function formatCountry(code: string): string {
  return countryNames.get(code.toLowerCase()) ?? code.toUpperCase();
}
