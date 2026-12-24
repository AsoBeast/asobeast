"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import {
  RATING_STARS,
  type RatingCounts,
  type ReviewTheme,
} from "@asobeast/shared";
import { GradedNumber } from "@/components/ui/graded";
import { formatNumber, formatRating, pluralize } from "@/lib/format";
import { grade } from "@/lib/grade";
import { ReportNote } from "./ReportBlock";
import { reportThemes, shortenedLine, type Shortened } from "./report-lists";
import { REPORT_ROW, ReportList } from "./ReportList";
import type { ReportReads } from "./report-reads";

const STARS_HIGH_TO_LOW = [...RATING_STARS].reverse();

const share = (count: number, total: number): string =>
  `${(total === 0 ? 0 : (count / total) * 100).toFixed(1)}%`;

function AverageRating({
  average,
  count,
}: {
  average: number | null;
  count: number | null;
}) {
  if (average === null || count === 0) {
    return <ReportNote>No rating is recorded yet.</ReportNote>;
  }
  return (
    <ReportNote>
      <span>{"Rated "}</span>
      <GradedNumber
        value={`${formatRating(average)} of 5`}
        grade={grade("rating", average)}
        label="Average rating"
        className="text-foreground"
      />
      <span>
        {count === null ? "." : ` from ${pluralize(count, "rating")}.`}
      </span>
    </ReportNote>
  );
}

function Stars({ counts, total }: { counts: RatingCounts; total: number }) {
  return (
    <ReportList title="Ratings by stars" empty={null}>
      {STARS_HIGH_TO_LOW.map((star) => (
        <li
          key={star}
          className={`${REPORT_ROW} grid-cols-[minmax(0,1fr)_auto_4rem]`}
        >
          <span className="font-medium">{pluralize(Number(star), "star")}</span>
          <span className="numeric">{formatNumber(counts[star])}</span>
          <span className="numeric text-right text-muted-foreground">
            {share(counts[star], total)}
          </span>
        </li>
      ))}
    </ReportList>
  );
}

function Themes({
  title,
  list,
  empty,
}: {
  title: string;
  list: Shortened<ReviewTheme>;
  empty: string;
}) {
  return (
    <ReportList
      title={title}
      note={list.total === 0 ? undefined : shortenedLine(list, "phrase")}
      empty={list.total === 0 ? empty : null}
    >
      {list.shown.map(({ phrase, mentions }) => (
        <li
          key={phrase}
          className={`${REPORT_ROW} grid-cols-[minmax(0,1fr)_auto]`}
        >
          <span translate="no" dir="auto" className="font-medium wrap-anywhere">
            {phrase}
          </span>
          <span className="text-muted-foreground">
            {`in ${pluralize(mentions, "review")}`}
          </span>
        </li>
      ))}
    </ReportList>
  );
}

export function ReportReviews({ reads }: { reads: ReportReads }) {
  const { data: app } = useSuspenseQuery(reads.app);
  const { data: histogram } = useSuspenseQuery(reads.histogram);
  const { data: found } = useSuspenseQuery(reads.themes);
  const { complaint, praise } = reportThemes(found.themes);
  const { ratingAvg = null, ratingCount = null } = app.latestSnapshot ?? {};

  return (
    <>
      <AverageRating average={ratingAvg} count={ratingCount} />
      {histogram.available &&
      histogram.counts !== null &&
      histogram.total !== null ? (
        <Stars counts={histogram.counts} total={histogram.total} />
      ) : null}
      {found.reviews === 0 ? (
        <ReportNote>
          No review is stored yet, so there is nothing to sum up.
        </ReportNote>
      ) : (
        <>
          <Themes
            title="What people complain about"
            list={complaint}
            empty="No complaint comes up often enough to list."
          />
          <Themes
            title="What people praise"
            list={praise}
            empty="No praise comes up often enough to list."
          />
          <ReportNote>
            {`Taken from ${pluralize(found.reviews, "stored review")}.`}
          </ReportNote>
        </>
      )}
    </>
  );
}
