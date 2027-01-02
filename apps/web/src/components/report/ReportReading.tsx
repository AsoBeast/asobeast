"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { RANK_DEPTH, type Store } from "@asobeast/shared";
import { REPORT_ROW, ReportList } from "./ReportList";
import type { ReportReads } from "./report-reads";

const DAILY = "One check a day, so a move within a day does not show.";

const OLDER_CHECK =
  "A day under a position means that the checks after it did not finish, so it is the position of that day.";

const STORE_NOTES: Record<Store, { source: string; positions: string }> = {
  APP_STORE: {
    source:
      "The public pages and search results of the App Store, and Apple's own search popularity where it is available. Difficulty and opportunity are estimates, and so is any popularity Apple does not publish.",
    positions: `${DAILY} A check asks for the first ${RANK_DEPTH} apps of a search, and >${RANK_DEPTH} means the app was not among them. ${OLDER_CHECK}`,
  },
  GOOGLE_PLAY: {
    source:
      "The public pages and search results of Google Play. Popularity, difficulty and opportunity are estimates made from them.",
    positions: `${DAILY} Google Play usually lists about 30 apps for a search, and a figure like >30 means the app was not among them. ${OLDER_CHECK}`,
  },
};

const NOT_IN_THE_REPORT = "in-app-events";

export function ReportReading({ reads }: { reads: ReportReads }) {
  const { data: audit } = useSuspenseQuery(reads.audit);
  const { data: app } = useSuspenseQuery(reads.app);
  const { source, positions } = STORE_NOTES[app.store];
  const notes = [
    { id: "source", label: "Where the data comes from", detail: source },
    { id: "positions", label: "Positions", detail: positions },
    ...(audit.limitations ?? []).filter(({ id }) => id !== NOT_IN_THE_REPORT),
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
