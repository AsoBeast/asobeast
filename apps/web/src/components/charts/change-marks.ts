import type { ChangeEventItem, ChangeField, Store } from "@asobeast/shared";
import { changedFieldsLabel } from "@/lib/change-labels";

export const CHART_MARK_KINDS = [
  "release",
  "visuals",
  "change",
  "competitorRelease",
  "spike",
] as const;
export type ChartMarkKind = (typeof CHART_MARK_KINDS)[number];

export interface ChartMark {
  date: string;
  kind: ChartMarkKind;
  lines: string[];
}

export const RELEASE_FIELDS: Record<Store, ChangeField[]> = {
  APP_STORE: ["version"],
  GOOGLE_PLAY: ["version", "whatsNew"],
};

const RELEASE_DAY_FIELDS: ReadonlySet<ChangeField> = new Set([
  "version",
  "whatsNew",
]);

const VISUAL_FIELDS: ReadonlySet<ChangeField> = new Set([
  "screenshots",
  "screenshotImages",
  "screenshotCaptions",
  "icon",
]);

const repeatsRelease = ({ field, localization }: ChangeEventItem) =>
  RELEASE_DAY_FIELDS.has(field) && Boolean(localization);

function withoutRepeatedReleases(
  events: readonly ChangeEventItem[],
): ChangeEventItem[] {
  const shown = new Map<string, string>();
  return events
    .filter((event) => !repeatsRelease(event))
    .toSorted((a, b) => a.capturedAt.localeCompare(b.capturedAt))
    .filter((event) => {
      if (event.field !== "version" || event.after === null) return true;
      const repeat = shown.get(event.appId) === event.after;
      shown.set(event.appId, event.after);
      return !repeat;
    });
}

function groupedBy(
  events: readonly ChangeEventItem[],
  keyOf: (event: ChangeEventItem) => string,
): Map<string, ChangeEventItem[]> {
  const groups = new Map<string, ChangeEventItem[]>();
  for (const event of events) {
    const key = keyOf(event);
    groups.set(key, [...(groups.get(key) ?? []), event]);
  }
  return groups;
}

const byDay = (events: readonly ChangeEventItem[]) =>
  groupedBy(withoutRepeatedReleases(events), (event) =>
    event.capturedAt.slice(0, 10),
  );

const isReleaseOn = (store: Store) => (event: ChangeEventItem) =>
  RELEASE_FIELDS[store].includes(event.field);

const releasedVersion = (events: readonly ChangeEventItem[]) =>
  events.findLast((event) => event.field === "version")?.after ?? null;

const changedLines = (fields: readonly ChangeField[]) =>
  fields.length === 0 ? [] : [`${changedFieldsLabel(fields)} changed`];

function ownMark(
  date: string,
  events: readonly ChangeEventItem[],
  store: Store,
): ChartMark {
  const fields = [...new Set(events.map((event) => event.field))];
  if (events.some(isReleaseOn(store))) {
    const version = releasedVersion(events);
    const others = fields.filter((field) => !RELEASE_DAY_FIELDS.has(field));
    return {
      date,
      kind: "release",
      lines: [
        version === null
          ? "New version released"
          : `Version ${version} released`,
        ...changedLines(others),
      ],
    };
  }
  return {
    date,
    kind: fields.every((field) => VISUAL_FIELDS.has(field))
      ? "visuals"
      : "change",
    lines: changedLines(fields),
  };
}

export function ownMarks(
  events: readonly ChangeEventItem[],
  store: Store,
): ChartMark[] {
  const own = events.filter((event) => !event.isCompetitor);
  return [...byDay(own)].map(([date, day]) => ownMark(date, day, store));
}

function competitorLine(events: readonly ChangeEventItem[]): string {
  const name = events[0]?.appName ?? "A competitor";
  const version = releasedVersion(events);
  return version === null
    ? `${name} released a new version`
    : `${name} ${version} released`;
}

export function competitorReleaseMarks(
  events: readonly ChangeEventItem[],
  store: Store,
): ChartMark[] {
  const releases = events.filter(
    (event) => event.isCompetitor && isReleaseOn(store)(event),
  );
  return [...byDay(releases)].map(([date, day]) => ({
    date,
    kind: "competitorRelease",
    lines: [...groupedBy(day, (event) => event.appId).values()]
      .map(competitorLine)
      .toSorted((a, b) => a.localeCompare(b)),
  }));
}

export function withSpikes(
  releases: readonly ChartMark[],
  spikes: readonly ChartMark[],
): ChartMark[] {
  const spikeDays = new Set(spikes.map(({ date }) => date));
  return [
    ...releases.filter(({ date }) => !spikeDays.has(date)),
    ...spikes.map((spike) => ({
      ...spike,
      lines: [
        ...spike.lines,
        ...releases
          .filter(({ date }) => date === spike.date)
          .flatMap(({ lines }) => lines),
      ],
    })),
  ];
}
