"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { pluralize } from "@/lib/format";
import { METADATA_FIELD_LABELS } from "@/lib/metadata-display";
import { Missing } from "./report-cells";
import { REPORT_ROW, ReportList } from "./ReportList";
import { printedField, type PrintedField } from "./report-privacy";
import type { ReportReads } from "./report-reads";

function findingsLine({ findings, chars, unread }: PrintedField): string {
  if (unread) return "Not read";
  if (chars === 0) return "No text recorded";
  return findings === 0
    ? "No problem found"
    : `${pluralize(findings, "problem")} found`;
}

function FieldRow({ field }: { field: PrintedField }) {
  return (
    <li className={`${REPORT_ROW} grid-cols-[minmax(0,1fr)_auto_6rem]`}>
      <span className="font-medium">{METADATA_FIELD_LABELS[field.field]}</span>
      <span className="text-muted-foreground">{findingsLine(field)}</span>
      <span className="numeric text-right">
        {field.unread ? (
          <Missing label="Characters not counted" />
        ) : (
          `${field.chars}/${field.limit}`
        )}
      </span>
      {field.messages.map((message) => (
        <p
          key={message}
          dir="auto"
          className="col-span-full text-caption wrap-anywhere text-muted-foreground"
        >
          {message}
        </p>
      ))}
    </li>
  );
}

export function ReportListing({ reads }: { reads: ReportReads }) {
  const { data: fields } = useSuspenseQuery({
    ...reads.listing,
    select: (audit) => audit.fields.map(printedField),
  });

  return (
    <ReportList
      title="Characters used and problems"
      empty={fields.length === 0 ? "The listing is not captured yet." : null}
    >
      {fields.map((field) => (
        <FieldRow key={field.field} field={field} />
      ))}
    </ReportList>
  );
}
