import type { ReactNode } from "react";
import { ReportBlock, ReportNote } from "./ReportBlock";

export const REPORT_ROW =
  "grid gap-x-3 gap-y-0.5 border-b border-border-subtle py-2 text-dense last:border-b-0";

export function ReportList({
  title,
  note,
  empty,
  children,
}: {
  title: string;
  note?: string;
  empty: string | null;
  children: ReactNode;
}) {
  return (
    <ReportBlock title={title} note={note}>
      {(headingId) =>
        empty === null ? (
          <ol
            aria-labelledby={headingId}
            className="flex list-none flex-col p-0"
          >
            {children}
          </ol>
        ) : (
          <ReportNote>{empty}</ReportNote>
        )
      }
    </ReportBlock>
  );
}
