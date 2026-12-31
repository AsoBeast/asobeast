"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import {
  utcDayOf,
  type CompetitorAnalysis,
  type CompetitorGapKeyword,
  type TrackedKeywordItem,
} from "@asobeast/shared";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { GradedNumber } from "@/components/ui/graded";
import { formatCountry } from "@/lib/format";
import { gapRows } from "@/lib/gap-lists";
import { grade } from "@/lib/grade";
import { lostPosition, staleCheckDay } from "@/lib/keyword-checks";
import { gapSentence } from "./gap-sentence";
import { KEYWORD_CELL, KeywordTable } from "./KeywordTable";
import { Missing, PositionFigure, ScoreFigure } from "./report-cells";
import { ReportBlock, ReportNote } from "./ReportBlock";
import { shorten, shortenedLine, uncoveredKeywords } from "./report-lists";
import {
  fieldKeywords,
  ONLY_PRIVATE,
  withoutPrivate,
  type FieldKeywords,
} from "./report-privacy";
import type { ReportReads } from "./report-reads";

const WINNABLE_KEYWORDS = 10;

const NOT_COVERED = "Not in your listing yet";
const WINNABLE = "Winnable now";

const NOTHING_MISSING =
  "No keyword worth adding is known to be missing from your listing.";

const NOTHING_WINNABLE = "No winnable gaps right now.";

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
      <span dir="auto">{names.get(bestCompetitorId) ?? "A competitor"}</span>{" "}
      <GradedNumber
        value={`#${bestCompetitorPosition}`}
        grade={grade("position", bestCompetitorPosition)}
        label="Competitor position"
      />
    </>
  );
}

function YourPosition({
  row,
  check,
  today,
}: {
  row: CompetitorGapKeyword;
  check: TrackedKeywordItem | undefined;
  today: string;
}) {
  return (
    <PositionFigure
      position={check ? check.latestPosition : row.yourPosition}
      depth={check?.latestDepth ?? null}
      resultCount={check?.latestResultCount}
      lost={check ? lostPosition(check) : null}
      staleOn={staleCheckDay(
        check ?? { active: true, latestCheckedOn: row.lastCheckedOn },
        today,
      )}
    />
  );
}

function Winnable({
  analysis,
  country,
  keywords,
  hidden,
  today,
}: {
  analysis: CompetitorAnalysis;
  country: string;
  keywords: TrackedKeywordItem[];
  hidden: FieldKeywords;
  today: string;
}) {
  const winnable = gapRows(analysis.gaps, "winnable", country, country);
  const list = shorten(withoutPrivate(winnable, hidden), WINNABLE_KEYWORDS);
  if (list.total === 0) {
    return (
      <ReportBlock title={WINNABLE}>
        <ReportNote>
          {winnable.length === 0
            ? gapSentence(analysis.gaps, country, NOTHING_WINNABLE)
            : ONLY_PRIVATE}
        </ReportNote>
      </ReportBlock>
    );
  }
  const names = new Map(
    analysis.metadataComparison.map(({ appId, name }) => [appId, name]),
  );
  const checks = new Map(
    keywords.map((keyword) => [keyword.keywordId, keyword]),
  );
  return (
    <ReportBlock title={WINNABLE} note={shortenedLine(list, "keyword")}>
      <Table density="compact" scrollLabel={WINNABLE} scrollFocus="overflow">
        <TableCaption className="sr-only">{WINNABLE}</TableCaption>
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
                <span>{row.text}</span>
              </TableCell>
              <TableCell numeric>
                <YourPosition
                  row={row}
                  check={checks.get(row.keywordId)}
                  today={today}
                />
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
  const { data: keywords, dataUpdatedAt } = useSuspenseQuery(reads.keywords);
  const { data: analysis } = useSuspenseQuery(reads.analysis);

  if (!keywords.some(({ active }) => active)) {
    return (
      <ReportNote>
        {`Opportunities appear once keywords are tracked in ${formatCountry(country)}.`}
      </ReportNote>
    );
  }

  const today = utcDayOf(dataUpdatedAt);
  const hidden = fieldKeywords(keywords);
  const missing = uncoveredKeywords(keywords);
  const uncovered = uncoveredKeywords(withoutPrivate(keywords, hidden));
  return (
    <>
      {uncovered.total === 0 ? (
        <ReportBlock title={NOT_COVERED}>
          <ReportNote>
            {missing.total === 0 ? NOTHING_MISSING : ONLY_PRIVATE}
          </ReportNote>
        </ReportBlock>
      ) : (
        <KeywordTable title={NOT_COVERED} list={uncovered} today={today} />
      )}
      <Winnable
        analysis={analysis}
        country={country}
        keywords={keywords}
        hidden={hidden}
        today={today}
      />
    </>
  );
}
