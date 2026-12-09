import type { ClockFormat } from "@asobeast/shared";
import {
  formatMoment,
  formatMomentClock,
  formatMomentDate,
  formatMomentDayMonth,
  formatUtcDateTime,
  NO_TIME,
} from "./format";

export type MomentForm = "moment" | "date" | "dayMonth" | "clock";

export interface MomentLabels {
  shown: string;
  title: string | null;
  spoken: string | null;
}

const FORMATTERS: Record<
  MomentForm,
  (value: string, zone: string, clock: ClockFormat) => string
> = {
  moment: formatMoment,
  date: formatMomentDate,
  dayMonth: formatMomentDayMonth,
  clock: formatMomentClock,
};

const SPEAKS_TITLE: ReadonlySet<MomentForm> = new Set(["moment", "clock"]);

export function momentLabels(
  value: string,
  zone: string,
  form: MomentForm,
  clock: ClockFormat,
): MomentLabels {
  const shown = FORMATTERS[form](value, zone, clock);
  if (shown === NO_TIME) return { shown, title: null, spoken: null };
  const local = form === "moment" ? shown : formatMoment(value, zone, clock);
  const utcMoment = formatUtcDateTime(value, clock);
  const utc = local === utcMoment ? null : utcMoment;
  if (utc === null) {
    return form === "clock"
      ? { shown, title: local, spoken: local }
      : { shown, title: null, spoken: null };
  }
  const title = `${local} (${utc})`;
  return {
    shown,
    title,
    spoken: SPEAKS_TITLE.has(form) ? title : `${shown} (${utc})`,
  };
}

export interface MomentPart {
  readonly moment: string;
  readonly form: MomentForm;
}

export type Phrase = readonly (string | MomentPart)[];

export const momentPart = (
  moment: string,
  form: MomentForm = "moment",
): MomentPart => ({ moment, form });

export function phraseText(
  phrase: Phrase,
  zone: string,
  clock: ClockFormat,
): string {
  return phrase
    .map((part) =>
      typeof part === "string"
        ? part
        : momentLabels(part.moment, zone, part.form, clock).shown,
    )
    .join("");
}
