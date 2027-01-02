import {
  CHANGE_FIELD_LABELS,
  isChangeTextField,
  type ChangeEventItem,
  type ChangeTextField,
  type ChangeTimeline,
} from "@asobeast/shared";
import { MAIN_CONTENT_ID } from "@/lib/main-content";
import { formatCountry, formatDayMonth } from "@/lib/format";
import { localizedLabel } from "@/lib/localizations";
import { dayOf } from "./change-fields";

export interface ChangeTextTwin {
  rank: number;
  of: number;
}

export function hasComparableText(event: ChangeEventItem): boolean {
  return isChangeTextField(event.field) && event.storedText !== undefined;
}

export function findEventInCachedChanges(
  entries: readonly (readonly [unknown, unknown])[],
  eventId: string,
): ChangeEventItem | null {
  if (eventId === "") return null;
  for (const [, value] of entries) {
    const timeline = value as Partial<ChangeTimeline> | undefined;
    if (!Array.isArray(timeline?.events)) continue;
    const match = timeline.events.find((item) => item.id === eventId);
    if (match) return match;
  }
  return null;
}

export function changeTextRowSubject(event: ChangeEventItem): string {
  const field = localizedLabel(
    CHANGE_FIELD_LABELS[event.field],
    event.localization,
  );
  const market = event.country ? ` in ${formatCountry(event.country)}` : "";
  const app = event.appName ?? "Unknown app";
  const day = formatDayMonth(dayOf(event));
  return `${field}${market} of ${app} on ${day}`;
}

export function compareTextButtonLabel(
  event: ChangeEventItem,
  twin?: ChangeTextTwin,
): string {
  const place = twin ? ` (${twin.rank} of ${twin.of})` : "";
  return `Compare text of ${changeTextRowSubject(event)}${place}`;
}

export function compareTextTwins(
  events: readonly ChangeEventItem[],
): Map<string, ChangeTextTwin> {
  const idsBySubject = new Map<string, string[]>();
  for (const event of events) {
    if (!hasComparableText(event)) continue;
    const subject = changeTextRowSubject(event);
    const ids = idsBySubject.get(subject);
    if (ids) ids.push(event.id);
    else idsBySubject.set(subject, [event.id]);
  }
  const twins = new Map<string, ChangeTextTwin>();
  for (const ids of idsBySubject.values()) {
    if (ids.length < 2) continue;
    ids.forEach((id, index) =>
      twins.set(id, { rank: index + 1, of: ids.length }),
    );
  }
  return twins;
}

export function changeTextSheetTitle(
  field: ChangeTextField | null,
  event: ChangeEventItem | null,
): string {
  if (field === null) return "Text before and after";
  const label = localizedLabel(CHANGE_FIELD_LABELS[field], event?.localization);
  return `Text before and after: ${label}`;
}

export function missingBeforeSentence(
  field: ChangeTextField,
  event: ChangeEventItem | null,
): string {
  if (event?.before === null) {
    return field === "summary"
      ? "The store showed no short description before this change."
      : "The store showed no description before this change.";
  }
  return "The text before this change was not stored.";
}

function escapeAttr(value: string): string {
  return typeof CSS !== "undefined" && typeof CSS.escape === "function"
    ? CSS.escape(value)
    : value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

export function changeTextCloseTarget(
  root: ParentNode,
  eventId: string,
  opener: HTMLElement | null,
): HTMLElement | null {
  if (opener?.isConnected && opener.dataset.changeText === eventId) {
    return opener;
  }
  if (eventId !== "") {
    const button = root.querySelector<HTMLElement>(
      `[data-change-text="${escapeAttr(eventId)}"]`,
    );
    if (button) return button;
  }
  return (
    root.querySelector<HTMLElement>("[data-changes-timeline]") ??
    root.querySelector<HTMLElement>(`#${MAIN_CONTENT_ID}`)
  );
}
