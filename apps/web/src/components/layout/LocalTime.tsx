"use client";

import { NO_TIME } from "@/lib/format";
import {
  momentLabels,
  type MomentForm,
  type Phrase,
} from "@/lib/moment-phrase";
import { useClockFormat, useViewerZone } from "@/lib/use-viewer-zone";

export function LocalTime({
  value,
  form = "moment",
  className,
}: {
  value: string | null;
  form?: MomentForm;
  className?: string;
}) {
  const zone = useViewerZone();
  const clock = useClockFormat();
  const dash = <span className={className}>{NO_TIME}</span>;
  if (value === null) return dash;
  const { shown, title, spoken } = momentLabels(value, zone, form, clock);
  if (shown === NO_TIME) return dash;
  if (title === null) {
    return (
      <time dateTime={value} className={className}>
        <span>{shown}</span>
      </time>
    );
  }
  return (
    <time dateTime={value} title={title} className={className}>
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{spoken}</span>
    </time>
  );
}

export function PhraseText({ phrase }: { phrase: Phrase }) {
  return phrase.map((part, index) =>
    typeof part === "string" ? (
      <span key={index}>{part}</span>
    ) : (
      <LocalTime key={index} value={part.moment} form={part.form} />
    ),
  );
}
