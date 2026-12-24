"use client";

import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import type { KeywordMover, RankDistribution } from "@asobeast/shared";
import { bandSegments } from "@/components/charts/rank-bands";
import { VisibilityPlot } from "@/components/charts/VisibilityPlot";
import { firstRunRows } from "@/components/onboarding/first-run-timeline";
import { daysPeriod } from "@/components/rankings/mover-change";
import { MoverList } from "@/components/rankings/MoverList";
import { formatCountry, formatNumber } from "@/lib/format";
import { presetDays } from "@/lib/ranges";
import { KeywordTable } from "./KeywordTable";
import { ReportBlock, ReportNote } from "./ReportBlock";
import { popularKeywords } from "./report-lists";
import { REPORT_RANGE, type ReportReads } from "./report-reads";

const MOVER_PERIOD = daysPeriod(7);

const COLLECTED = ["rankings", "scores"];

const VISIBILITY_TITLE = `Search visibility, last ${presetDays(REPORT_RANGE)} days`;

function Collecting({ reads }: { reads: ReportReads }) {
  const { data, dataUpdatedAt } = useQuery(reads.firstRun);
  if (!data || data.complete) return null;
  return firstRunRows(data, dataUpdatedAt)
    .filter(
      ({ stage, state }) => COLLECTED.includes(stage) && state !== "ready",
    )
    .map(({ stage, detail }) => <ReportNote key={stage}>{detail}</ReportNote>);
}

function Bands({ distribution }: { distribution: RankDistribution }) {
  const bands = bandSegments(distribution);
  if (bands.length === 0) return null;
  return (
    <ReportBlock title="Where your keywords rank">
      {(headingId) => (
        <ul
          aria-labelledby={headingId}
          className="flex list-none flex-wrap gap-x-6 gap-y-1 p-0 text-dense"
        >
          {bands.map((band) => (
            <li key={band.key} className="flex items-baseline gap-1.5">
              <span className="text-muted-foreground">{band.label}</span>
              <span className="numeric font-medium">
                {formatNumber(band.count)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </ReportBlock>
  );
}

function Movers({
  id,
  title,
  movers,
}: {
  id: string;
  title: string;
  movers: KeywordMover[];
}) {
  if (movers.length === 0) return null;
  return (
    <ReportBlock title={title}>
      <MoverList
        movers={movers}
        period={MOVER_PERIOD}
        empty=""
        changeHeading="7d change"
        hrefOf={({ keywordId }) => `/apps/${id}/rankings?keywords=${keywordId}`}
        lead={({ text }) => (
          <span translate="no" dir="auto" className="font-medium wrap-anywhere">
            {text}
          </span>
        )}
      />
    </ReportBlock>
  );
}

export function ReportKeywords({
  id,
  country,
  reads,
}: {
  id: string;
  country: string;
  reads: ReportReads;
}) {
  const { data: keywords } = useSuspenseQuery(reads.keywords);
  const { data: summary } = useSuspenseQuery(reads.summary);
  const { data: visibility } = useSuspenseQuery(reads.visibility);
  const popular = popularKeywords(keywords);

  if (popular.total === 0) {
    return (
      <ReportNote>
        {`No keywords are tracked in ${formatCountry(country)} yet.`}
      </ReportNote>
    );
  }

  const { up, down } = summary.movers;
  return (
    <>
      <Collecting reads={reads} />
      <ReportBlock title={VISIBILITY_TITLE}>
        <VisibilityPlot points={visibility.points} label={VISIBILITY_TITLE} />
      </ReportBlock>
      <Bands distribution={summary.rankDistribution} />
      {up.length + down.length === 0 ? (
        <ReportNote>{`No keyword moved ${MOVER_PERIOD.span}.`}</ReportNote>
      ) : (
        <>
          <Movers id={id} title="Biggest climbers" movers={up} />
          <Movers id={id} title="Biggest fallers" movers={down} />
        </>
      )}
      <KeywordTable title="Most popular keywords" list={popular} />
    </>
  );
}
