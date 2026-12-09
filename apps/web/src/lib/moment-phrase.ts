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

const FORMATTERS: Record<MomentForm, (value: string, zone: string) => string> =
  {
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
): MomentLabels {
  const shown = FORMATTERS[form](value, zone);
  if (shown === NO_TIME) return { shown, title: null, spoken: null };
  const local = formatMoment(value, zone);
  const utcMoment = formatUtcDateTime(value);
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
