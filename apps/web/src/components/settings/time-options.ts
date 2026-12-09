import {
  FORMER_TIME_ZONE_NAMES,
  isClockFormat,
  TIME_ZONES,
  type ClockFormat,
} from "@asobeast/shared";
import { formatZoneOffset, TWELVE_HOUR, TWENTY_FOUR_HOUR } from "@/lib/format";
import { readableZone } from "@/lib/time-preference";

export interface ZoneOption {
  value: string | null;
  name: string;
  offset: string;
  keywords: string[];
}

export interface ClockOption {
  value: ClockFormat | null;
  label: string;
}

export const AUTOMATIC = "Automatic";

const UTC = "UTC";

const wordsOf = (zone: string): string[] => [
  zone,
  zone.replace(/[_/]/g, " ").toLowerCase(),
];

const keywordsOf = (zone: string): string[] => {
  const former = FORMER_TIME_ZONE_NAMES[zone];
  return former ? [...wordsOf(zone), ...wordsOf(former)] : wordsOf(zone);
};

const zoneOption = (zone: string, at: Date): ZoneOption => ({
  value: zone,
  name: zone,
  offset: formatZoneOffset(zone, at),
  keywords: keywordsOf(zone),
});

export function zoneOptions(
  stored: string | null,
  browser: string,
  at: Date,
  readable: (zone: string) => boolean = readableZone,
): ZoneOption[] {
  const listed = TIME_ZONES.filter(readable);
  const unlisted =
    stored !== null && stored !== UTC && !listed.includes(stored)
      ? [stored]
      : [];
  return [
    {
      value: null,
      name: AUTOMATIC,
      offset: formatZoneOffset(browser, at),
      keywords: keywordsOf(browser),
    },
    ...[UTC, ...unlisted, ...listed].map((zone) => zoneOption(zone, at)),
  ];
}

export function zoneFilter(
  value: string,
  search: string,
  keywords: readonly string[] = [],
): number {
  const wanted = search.trim().toLowerCase();
  return [value, ...keywords].some((text) =>
    text.toLowerCase().includes(wanted),
  )
    ? 1
    : 0;
}

const CLOCK_WORDS: Record<ClockFormat, string> = {
  "12h": "12 hour",
  "24h": "24 hour",
};

const AUTOMATIC_CLOCK = "automatic";

export function clockSelectValue(clock: ClockFormat | null): string {
  return clock ?? AUTOMATIC_CLOCK;
}

export function clockFromSelectValue(value: string): ClockFormat | null {
  return isClockFormat(value) ? value : null;
}

export function clockOptions(browser: ClockFormat): ClockOption[] {
  return [
    { value: null, label: `${AUTOMATIC} (${CLOCK_WORDS[browser]})` },
    { value: TWELVE_HOUR, label: CLOCK_WORDS[TWELVE_HOUR] },
    { value: TWENTY_FOUR_HOUR, label: CLOCK_WORDS[TWENTY_FOUR_HOUR] },
  ];
}
