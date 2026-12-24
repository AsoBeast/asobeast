"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { RANK_DEPTH } from "@asobeast/shared";
import { storeLabel } from "@/lib/format";
import { REPORT_ROW, ReportList } from "./ReportList";
import type { ReportReads } from "./report-reads";

const DAILY = "One check a day, so a move within a day does not show.";

export function ReportReading({ reads }: { reads: ReportReads }) {
  const { data: audit } = useSuspenseQuery(reads.audit);
  const { data: app } = useSuspenseQuery(reads.app);
  const store = storeLabel(app.store);
  const notes = [
    {
      id: "source",
      label: "Where the data comes from",
      detail: `The public pages and search results of ${store}. Popularity, difficulty and opportunity are estimates made from them.`,
    },
    {
      id: "positions",
      label: "Positions",
      detail:
        app.store === "GOOGLE_PLAY"
          ? `${DAILY} Google Play usually lists about 30 apps for a search, and a figure like >30 means the app was not among them.`
          : `${DAILY} A check asks for the first ${RANK_DEPTH} apps of a search, and >${RANK_DEPTH} means the app was not among them.`,
    },
    ...(audit.limitations ?? []),
  ];

  return (
    <ReportList title="What the figures mean" empty={null}>
      {notes.map(({ id, label, detail }) => (
        <li key={id} className={REPORT_ROW}>
          <span className="font-medium">{label}</span>
          <span className="text-caption text-muted-foreground">{detail}</span>
        </li>
      ))}
    </ReportList>
  );
}
