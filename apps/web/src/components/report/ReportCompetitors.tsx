"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import type {
  AuditBenchmarks,
  CompetitorGaps,
  CompetitorMetadataRow,
  PositionMapPoint,
  Store,
} from "@asobeast/shared";
import {
  comparison,
  COMPARISON_LABEL,
  formatBenchmarkValue,
} from "@/components/audit/benchmark-comparison";
import { threatText } from "@/components/competitors/gap-columns";
import {
  listingLines,
  type ListingLine,
} from "@/components/competitors/standing";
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
import { formatMeasure, formatRating } from "@/lib/format";
import { gapRows } from "@/lib/gap-lists";
import { grade } from "@/lib/grade";
import { gapSentence, NO_COMPETITOR } from "./gap-sentence";
import { KEYWORD_CELL } from "./KeywordTable";
import { AppName, Missing } from "./report-cells";
import { ReportBlock, ReportNote } from "./ReportBlock";
import { reportRivals, shorten, shortenedLine } from "./report-lists";
import {
  fieldKeywords,
  ONLY_PRIVATE,
  withoutPrivate,
  type FieldKeywords,
} from "./report-privacy";
import { REPORT_ROW, ReportList } from "./ReportList";
import type { ReportReads } from "./report-reads";

const THREATS = 5;

const NO_THREAT = "No competitor passed you or is closing in right now.";

const STANDING = "Visibility and rating";
const LISTING_TEXT = "What the listings say";
const BENCHMARKS = "Against the median competitor";

type NameNote = (app: { appId: string; isYou: boolean }) => string | null;

function Standing({
  rows,
  note,
  nameNote,
}: {
  rows: PositionMapPoint[];
  note: string;
  nameNote: NameNote;
}) {
  return (
    <ReportBlock title={STANDING} note={note}>
      <Table density="compact" scrollLabel={STANDING} scrollFocus="overflow">
        <TableCaption className="sr-only">{STANDING}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>App</TableHead>
            <TableHead numeric>Visibility</TableHead>
            <TableHead numeric>Rating</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.appId}>
              <TableCell className={KEYWORD_CELL}>
                <AppName name={row.name} note={nameNote(row)} />
              </TableCell>
              <TableCell numeric>
                {row.checked === false ? (
                  <Missing label="Not checked yet" />
                ) : (
                  <span>{formatMeasure(row.visibility)}</span>
                )}
              </TableCell>
              <TableCell numeric>
                {row.ratingAvg === null ? (
                  <Missing label="No rating yet" />
                ) : (
                  <GradedNumber
                    value={formatRating(row.ratingAvg)}
                    grade={grade("rating", row.ratingAvg)}
                    label="Rating"
                    aligned
                  />
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ReportNote>
        Visibility counts keywords from every market you track. A keyword not
        checked yet for an app counts as not ranked.
      </ReportNote>
    </ReportBlock>
  );
}

function ListingText({
  line: { label, text, count, unread },
}: {
  line: ListingLine;
}) {
  const missing = unread ? (
    <span className="text-muted-foreground">Not read</span>
  ) : (
    <Missing label={`No ${label.toLowerCase()} recorded`} />
  );
  return (
    <div className="flex items-baseline gap-3">
      <span className="w-14 shrink-0 text-caption text-muted-foreground">
        {label}
      </span>
      <span dir="auto" className="min-w-0 flex-1 wrap-anywhere">
        {text ?? missing}
      </span>
      <span className="numeric text-muted-foreground">{count}</span>
    </div>
  );
}

function ListingTexts({
  listings,
  store,
  nameNote,
}: {
  listings: CompetitorMetadataRow[];
  store: Store;
  nameNote: NameNote;
}) {
  return (
    <ReportList
      title={LISTING_TEXT}
      empty={listings.length === 0 ? "No listing is captured yet." : null}
    >
      {listings.map((listing) => (
        <li key={listing.appId} className={REPORT_ROW}>
          <p className="font-medium wrap-anywhere">
            <AppName name={listing.name} note={nameNote(listing)} />
          </p>
          {listingLines(listing, store).map((line) => (
            <ListingText key={line.label} line={line} />
          ))}
        </li>
      ))}
    </ReportList>
  );
}

function Benchmarks({
  benchmarks,
}: {
  benchmarks: AuditBenchmarks | null | undefined;
}) {
  if (!benchmarks || benchmarks.rows.length === 0) return null;
  return (
    <ReportBlock title={BENCHMARKS}>
      <Table density="compact" scrollLabel={BENCHMARKS} scrollFocus="overflow">
        <TableCaption className="sr-only">{BENCHMARKS}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Measure</TableHead>
            <TableHead numeric>You</TableHead>
            <TableHead numeric>Median</TableHead>
            <TableHead numeric>Best</TableHead>
            <TableHead>Standing</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {benchmarks.rows.map((row) => (
            <TableRow key={row.metric}>
              <TableCell className={KEYWORD_CELL}>
                <span>{row.label}</span>
              </TableCell>
              {[row.you, row.median, row.best].map((value, index) => (
                <TableCell key={index} numeric>
                  <span>{formatBenchmarkValue(row.metric, value)}</span>
                </TableCell>
              ))}
              <TableCell>
                <span>{COMPARISON_LABEL[comparison(row)]}</span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </ReportBlock>
  );
}

function Threats({
  gaps,
  country,
  hidden,
}: {
  gaps: CompetitorGaps;
  country: string;
  hidden: FieldKeywords;
}) {
  const known = gapRows(gaps, "threats", country, country);
  const threats = shorten(withoutPrivate(known, hidden), THREATS);
  const none =
    known.length === 0 ? gapSentence(gaps, country, NO_THREAT) : ONLY_PRIVATE;
  return (
    <ReportList
      title="Threats"
      note={threats.total === 0 ? undefined : shortenedLine(threats, "keyword")}
      empty={threats.total === 0 ? none : null}
    >
      {threats.shown.map((row) => (
        <li
          key={row.keywordId}
          className={`${REPORT_ROW} grid-cols-[minmax(0,1fr)_auto]`}
        >
          <span translate="no" dir="auto" className="font-medium wrap-anywhere">
            {row.text}
          </span>
          <span className="text-muted-foreground">{threatText(row)}</span>
        </li>
      ))}
    </ReportList>
  );
}

export function ReportCompetitors({
  country,
  reads,
}: {
  country: string;
  reads: ReportReads;
}) {
  const { data: analysis } = useSuspenseQuery(reads.analysis);
  const { data: audit } = useSuspenseQuery(reads.audit);
  const { data: app } = useSuspenseQuery(reads.app);
  const { data: keywords } = useSuspenseQuery(reads.keywords);
  const { rows, rivals } = reportRivals(analysis.positionMap);

  if (rivals.total === 0) {
    return (
      <ReportNote>
        {gapSentence(analysis.gaps, country, NO_COMPETITOR)}
      </ReportNote>
    );
  }
  const listings = new Map(
    analysis.metadataComparison.map((listing) => [listing.appId, listing]),
  );
  const delisted = new Set(
    app.competitors.flatMap(({ id, delistedAt }) => (delistedAt ? [id] : [])),
  );
  const nameNote: NameNote = ({ appId, isYou }) => {
    if (isYou) return "you";
    return delisted.has(appId) ? "delisted" : null;
  };
  return (
    <>
      <Standing
        rows={rows}
        note={shortenedLine(rivals, "competitor")}
        nameNote={nameNote}
      />
      <ListingTexts
        listings={rows.flatMap(({ appId }) => listings.get(appId) ?? [])}
        store={app.store}
        nameNote={nameNote}
      />
      <Benchmarks benchmarks={audit.benchmarks} />
      <Threats
        gaps={analysis.gaps}
        country={country}
        hidden={fieldKeywords(keywords)}
      />
    </>
  );
}
