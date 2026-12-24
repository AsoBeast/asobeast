"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import type {
  CompetitorAnalysis,
  CompetitorGapKeyword,
} from "@asobeast/shared";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCountry } from "@/lib/format";
import { gapEmpty, gapRows, type GapEmpty } from "@/lib/gap-lists";
import { KEYWORD_CELL, KeywordTable } from "./KeywordTable";
import { Missing, ScoreFigure } from "./report-cells";
import { ReportBlock, ReportNote } from "./ReportBlock";
import { shorten, shortenedLine, uncoveredKeywords } from "./report-lists";
import type { ReportReads } from "./report-reads";

const WINNABLE_KEYWORDS = 10;

const NOT_COVERED = "Not in your listing yet";
const WINNABLE = "Winnable now";

const NOTHING_MISSING =
  "No keyword worth adding is known to be missing from your listing.";

const NOTHING_WINNABLE: Record<GapEmpty, string> = {
  none: "No winnable gaps right now.",
  noCompetitors: "No competitor is tracked, so there is nothing to compare.",
  allDelisted: "Every competitor you track is delisted.",
  notCompared: "Your competitors have not been checked yet.",
};

function CompetitorCell({
  row: { bestCompetitorId, bestCompetitorPosition },
  names,
}: {
  row: CompetitorGapKeyword;
  names: ReadonlyMap<string, string | null>;
}) {
  if (bestCompetitorId === null || bestCompetitorPosition === null) {
    return <Missing label="No competitor ranks" />;
  }
  return (
    <>
      <span dir="auto">{names.get(bestCompetitorId) ?? "A competitor"}</span>
      <span className="numeric">{` #${bestCompetitorPosition}`}</span>
    </>
  );
}

function Winnable({
  analysis,
  country,
}: {
  analysis: CompetitorAnalysis;
  country: string;
}) {
  const list = shorten(
    gapRows(analysis.gaps, "winnable", country, country),
    WINNABLE_KEYWORDS,
  );
  if (list.total === 0) {
    return (
      <ReportBlock title={WINNABLE}>
        <ReportNote>
          {NOTHING_WINNABLE[gapEmpty(analysis.gaps.coverage, country)]}
        </ReportNote>
      </ReportBlock>
    );
  }
  const names = new Map(
    analysis.metadataComparison.map(({ appId, name }) => [appId, name]),
  );
  return (
    <ReportBlock title={WINNABLE} note={shortenedLine(list, "keyword")}>
      {(headingId) => (
        <Table
          density="compact"
          aria-labelledby={headingId}
          scrollLabel={WINNABLE}
          scrollFocus="overflow"
        >
          <TableHeader>
            <TableRow>
              <TableHead>Keyword</TableHead>
              <TableHead numeric>You</TableHead>
              <TableHead>Best competitor</TableHead>
              <TableHead numeric>Popularity</TableHead>
              <TableHead numeric>Opportunity</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.shown.map((row) => (
              <TableRow key={row.keywordId}>
                <TableCell translate="no" dir="auto" className={KEYWORD_CELL}>
                  {row.text}
                </TableCell>
                <TableCell numeric>
                  {row.yourPosition ?? <Missing label="Not ranked" />}
                </TableCell>
                <TableCell className="whitespace-normal wrap-anywhere">
                  <CompetitorCell row={row} names={names} />
                </TableCell>
                <TableCell numeric>
                  <ScoreFigure
                    metric="popularity"
                    label="Popularity"
                    value={row.volume}
                  />
                </TableCell>
                <TableCell numeric>
                  <ScoreFigure
                    metric="opportunity"
                    label="Opportunity"
                    value={row.opportunity}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </ReportBlock>
  );
}

export function ReportOpportunities({
  country,
  reads,
}: {
  country: string;
  reads: ReportReads;
}) {
  const { data: keywords } = useSuspenseQuery(reads.keywords);
  const { data: analysis } = useSuspenseQuery(reads.analysis);

  if (!keywords.some(({ active }) => active)) {
    return (
      <ReportNote>
        {`Opportunities appear once keywords are tracked in ${formatCountry(country)}.`}
      </ReportNote>
    );
  }

  const uncovered = uncoveredKeywords(keywords);
  return (
    <>
      {uncovered.total === 0 ? (
        <ReportBlock title={NOT_COVERED}>
          <ReportNote>{NOTHING_MISSING}</ReportNote>
        </ReportBlock>
      ) : (
        <KeywordTable title={NOT_COVERED} list={uncovered} />
      )}
      <Winnable analysis={analysis} country={country} />
    </>
  );
}
