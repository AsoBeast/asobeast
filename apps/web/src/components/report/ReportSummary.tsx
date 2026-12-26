"use client";

import type { ReactNode } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import type { AppAuditResult, AuditFactorResult } from "@asobeast/shared";
import { PriorityWord } from "@/components/actions/PriorityWord";
import {
  EFFORT_LABEL,
  gradeLabel,
  liftLabel,
  measuredLine,
  potentialLine,
  scoreRingLabel,
  scoreStatus,
  STATUS_LABEL,
} from "@/components/audit/audit-copy";
import { topFixes } from "@/components/audit/top-fixes";
import { ScoreRing } from "@/components/ui/score-ring";
import { formatMeasure } from "@/lib/format";
import { ReportBlock, ReportNote } from "./ReportBlock";
import { weakestFactors } from "./report-lists";
import { fieldKeywords, printedFix, type PrintedFix } from "./report-privacy";
import type { ReportReads } from "./report-reads";

const FIRST_FIXES = 5;

const LIST = "flex list-none flex-col p-0";

const ROW =
  "grid gap-x-3 gap-y-0.5 border-b border-border-subtle py-2 text-dense last:border-b-0";

function Score({ audit }: { audit: AppAuditResult }) {
  const { overall, grade, confidence, potential } = audit;
  return (
    <div className="flex items-center gap-4">
      <ScoreRing
        value={overall}
        size={104}
        stroke={8}
        label={scoreRingLabel(overall, grade, confidence)}
      >
        <span className="numeric text-metric">
          {overall === null ? "—" : Math.round(overall)}
        </span>
      </ScoreRing>
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="text-label text-muted-foreground">ASO score</h3>
        <p className="text-heading">{gradeLabel(grade)}</p>
        <div className="text-caption text-muted-foreground">
          {confidence === undefined ? null : <p>{measuredLine(confidence)}</p>}
          {potential === null || potential === undefined ? null : (
            <p>{potentialLine(potential)}</p>
          )}
          <p>Counts keywords from every market you track.</p>
        </div>
      </div>
    </div>
  );
}

function SummaryList({
  title,
  empty,
  children,
}: {
  title: string;
  empty: string | null;
  children: ReactNode;
}) {
  return (
    <ReportBlock title={title}>
      {(headingId) =>
        empty === null ? (
          <ol aria-labelledby={headingId} className={LIST}>
            {children}
          </ol>
        ) : (
          <ReportNote>{empty}</ReportNote>
        )
      }
    </ReportBlock>
  );
}

function ProblemRow({ factor }: { factor: AuditFactorResult }) {
  return (
    <li className={`${ROW} grid-cols-[minmax(0,1fr)_auto_4rem]`}>
      <span className="font-medium wrap-anywhere">{factor.label}</span>
      <span className="text-muted-foreground">
        {STATUS_LABEL[scoreStatus(factor.score)]}
      </span>
      <span className="numeric text-right">
        {factor.score === null ? "—" : `${formatMeasure(factor.score)} / 10`}
      </span>
    </li>
  );
}

function FixRow({ item }: { item: PrintedFix }) {
  return (
    <li className={`${ROW} grid-cols-[4rem_minmax(0,1fr)_auto]`}>
      <span>
        {item.impact ? <PriorityWord priority={item.impact} /> : null}
      </span>
      <div className="flex min-w-0 flex-col">
        <span dir="auto" className="font-medium wrap-anywhere">
          {item.label}
        </span>
        {item.fix ? (
          <span
            dir="auto"
            className="text-caption wrap-anywhere text-muted-foreground"
          >
            {item.fix}
          </span>
        ) : null}
      </div>
      <span className="flex flex-col text-right whitespace-nowrap">
        <span className="numeric font-medium">{liftLabel(item.lift)}</span>
        {item.effort ? (
          <span className="text-caption text-muted-foreground">
            {EFFORT_LABEL[item.effort]}
          </span>
        ) : null}
      </span>
    </li>
  );
}

const noProblem = (audit: AppAuditResult): string =>
  audit.overall === null
    ? "Nothing is scored yet."
    : "No scored part of the audit needs work right now.";

export function ReportSummary({ reads }: { reads: ReportReads }) {
  const { data: audit } = useSuspenseQuery(reads.audit);
  const { data: keywords } = useSuspenseQuery(reads.keywords);
  const hidden = fieldKeywords(keywords);
  const problems = weakestFactors(audit.factors);
  const fixes = topFixes(audit.recommendations, FIRST_FIXES);

  return (
    <>
      <Score audit={audit} />
      <SummaryList
        title="Main problems"
        empty={problems.length === 0 ? noProblem(audit) : null}
      >
        {problems.map((factor) => (
          <ProblemRow key={factor.id} factor={factor} />
        ))}
      </SummaryList>
      <SummaryList
        title="What to do first"
        empty={
          fixes.length === 0 ? "No change is waiting on you right now." : null
        }
      >
        {fixes.map((fix) => (
          <FixRow
            key={`${fix.factorId}-${fix.checkId}`}
            item={printedFix(fix, audit.factors, hidden)}
          />
        ))}
      </SummaryList>
    </>
  );
}
