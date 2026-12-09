import {
  CURRENCY_PATTERN,
  formatRankPosition,
  type PlanLimit,
  type Store,
} from "@asobeast/shared";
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
const zonedDateFormatters = new Map<string, Intl.DateTimeFormat>();

function dateFormatterIn(timeZone: string): Intl.DateTimeFormat {
  const cached = zonedDateFormatters.get(timeZone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  zonedDateFormatters.set(timeZone, formatter);
  return formatter;
}

const dateFormatter = dateFormatterIn("UTC");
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

export function formatDate(value: string | null): string {
  if (!value) return "—";
  return dateFormatter.format(new Date(value));
}

export function formatDateIn(instant: Date, timeZone: string): string {
  return dateFormatterIn(timeZone).format(instant);
}

export function formatDayMonth(value: string): string {
  return dayMonthFormatter.format(new Date(value));
}

export function formatMonth(value: string): string {
  return monthFormatter.format(new Date(value));
}

function formatClock(instant: Date): string {
  const hours = instant.getUTCHours();
  const minutes = String(instant.getUTCMinutes()).padStart(2, "0");
  return `${hours % 12 || 12}:${minutes} ${hours < 12 ? "AM" : "PM"}`;
}

export function formatUtcClock(value: string): string {
  return `${formatClock(new Date(value))} UTC`;
}

export function formatUtcDateTime(value: string): string {
  const instant = new Date(value);
  return `${dateFormatter.format(instant)}, ${formatClock(instant)} UTC`;
}

export function formatRelativeTime(value: string, now: number): string {
  const diff = new Date(value).getTime() - now;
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
