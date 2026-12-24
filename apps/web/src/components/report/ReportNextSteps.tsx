"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { shortenedLine } from "./report-lists";
import { REPORT_ROW, ReportList } from "./ReportList";
import { fieldKeywords, nextSteps } from "./report-privacy";
import type { ReportReads } from "./report-reads";

export function ReportNextSteps({ reads }: { reads: ReportReads }) {
  const { data: keywords } = useSuspenseQuery(reads.keywords);
  const { data: actions } = useSuspenseQuery(reads.actions);
  const steps = nextSteps(actions.items, fieldKeywords(keywords));
  const none =
    actions.items.length === 0
      ? "No action of high or critical priority is open."
      : "No action to list here beyond the fixes in the summary.";

  return (
    <ReportList
      title="Most important open actions"
      note={steps.total === 0 ? undefined : shortenedLine(steps, "action")}
      empty={steps.total === 0 ? none : null}
    >
      {steps.shown.map(({ id, title, keyword }) => (
        <li key={id} className={REPORT_ROW}>
          <span className="font-medium">{title}</span>
          {keyword === null ? null : (
            <span
              translate="no"
              dir="auto"
              className="wrap-anywhere text-muted-foreground"
            >
              {keyword}
            </span>
          )}
        </li>
      ))}
    </ReportList>
  );
}
