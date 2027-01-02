"use client";

import { useQuery, useSuspenseQueries } from "@tanstack/react-query";
import {
  utcDayOf,
  type KeywordMover,
  type RankDistribution,
} from "@asobeast/shared";
import { bandSegments } from "@/components/charts/rank-bands";
import { VisibilityPlot } from "@/components/charts/VisibilityPlot";
import {
  failedRead,
  InlineQueryError,
} from "@/components/layout/InlineQueryError";
import { firstRunRows } from "@/components/onboarding/first-run-timeline";
import { daysPeriod } from "@/components/rankings/mover-change";
import { MoverList } from "@/components/rankings/MoverList";
import {
  formatCountry,
  formatDayMonth,
  formatNumber,
  pluralize,
} from "@/lib/format";
import { marketStaleDay } from "@/lib/keyword-checks";
import { presetDays } from "@/lib/ranges";
import { KeywordTable } from "./KeywordTable";
import { ReportBlock, ReportNote } from "./ReportBlock";
import { popularKeywords } from "./report-lists";
import { fieldKeywords, withoutPrivate } from "./report-privacy";
import { REPORT_RANGE, type ReportReads } from "./report-reads";

const MOVER_PERIOD = daysPeriod(7);

const COLLECTED = ["rankings", "scores"];

const VISIBILITY_TITLE = `Search visibility, last ${presetDays(REPORT_RANGE)} days`;

function Collecting({ reads }: { reads: ReportReads }) {
  const read = useQuery(reads.progress);
  const { data, dataUpdatedAt } = read;
  if (failedRead(read)) {
    return (
      <InlineQueryError
        message="Could not check whether every keyword is collected."
        read={read}
      />
    );
  }
  if (!data || data.firstRun.complete) return null;
  return firstRunRows(data.firstRun, dataUpdatedAt)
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

function Movers({ title, movers }: { title: string; movers: KeywordMover[] }) {
  if (movers.length === 0) return null;
  return (
    <ReportBlock title={title}>
      <MoverList
        movers={movers}
        period={MOVER_PERIOD}
        empty=""
        changeHeading="7d change"
        lead={({ text }) => (
          <span translate="no" dir="auto" className="font-medium wrap-anywhere">
            {text}
          </span>
        )}
      />
    </ReportBlock>
  );
}

const oldMarketLine = (day: string): string =>
  `The last keyword check here finished on ${formatDayMonth(day)}, so the positions, counts and moves below are from that day or earlier.`;

const leftOutLine = (count: number): string =>
  `${pluralize(count, "keyword")} ${count === 1 ? "comes" : "come"} from your private keyword field, so this report does not list ${count === 1 ? "it" : "them"}.`;

export function ReportKeywords({
  country,
  reads,
}: {
  country: string;
  reads: ReportReads;
}) {
  const [
    { data: keywords, dataUpdatedAt },
    { data: summary },
    { data: visibility },
  ] = useSuspenseQueries({
    queries: [reads.keywords, reads.summary, reads.visibility],
  });
  const today = utcDayOf(dataUpdatedAt);
  const hidden = fieldKeywords(keywords);
  const popular = popularKeywords(withoutPrivate(keywords, hidden));

  if (popular.total + hidden.total === 0) {
    return (
      <ReportNote>
        {`No keywords are tracked in ${formatCountry(country)} yet.`}
      </ReportNote>
    );
  }

  const oldMarketDay = marketStaleDay(keywords, today);
  const { up, down } = summary.movers;
  const climbers = withoutPrivate(up, hidden);
  const fallers = withoutPrivate(down, hidden);
  return (
    <>
      <Collecting reads={reads} />
      {oldMarketDay === null ? null : (
        <ReportNote leads>{oldMarketLine(oldMarketDay)}</ReportNote>
      )}
      <ReportBlock title={VISIBILITY_TITLE}>
        <VisibilityPlot points={visibility.points} label={VISIBILITY_TITLE} />
      </ReportBlock>
      <Bands distribution={summary.rankDistribution} />
      {climbers.length + fallers.length === 0 ? (
        <ReportNote>
          {up.length + down.length === 0
            ? `No keyword moved ${MOVER_PERIOD.span}.`
            : `The keywords that moved most ${MOVER_PERIOD.span} are private, so none is listed here.`}
        </ReportNote>
      ) : (
        <>
          <Movers title="Biggest climbers" movers={climbers} />
          <Movers title="Biggest fallers" movers={fallers} />
        </>
      )}
      {popular.total === 0 ? null : (
        <KeywordTable
          title="Most popular keywords"
          list={popular}
          today={today}
        />
      )}
      {hidden.total === 0 ? null : (
        <ReportNote>{leftOutLine(hidden.total)}</ReportNote>
      )}
    </>
  );
}
