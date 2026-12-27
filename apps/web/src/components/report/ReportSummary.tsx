"use client";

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
import { REPORT_ROW, ReportList } from "./ReportList";
import { shorten, shortenedLine, weakestFactors } from "./report-lists";
import { fieldKeywords, printedFix, type PrintedFix } from "./report-privacy";
import type { ReportReads } from "./report-reads";

const FIRST_FIXES = 5;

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

function ProblemRow({ factor }: { factor: AuditFactorResult }) {
  return (
    <li className={`${REPORT_ROW} grid-cols-[minmax(0,1fr)_auto_4rem]`}>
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
    <li className={`${REPORT_ROW} grid-cols-[4rem_minmax(0,1fr)_auto]`}>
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
  const fixes = shorten(
    topFixes(audit.recommendations, Number.POSITIVE_INFINITY),
    FIRST_FIXES,
  );

  return (
    <>
      <Score audit={audit} />
      <ReportList
        title="Main problems"
        note={
          problems.total === 0 ? undefined : shortenedLine(problems, "problem")
        }
        empty={problems.total === 0 ? noProblem(audit) : null}
      >
        {problems.shown.map((factor) => (
          <ProblemRow key={factor.id} factor={factor} />
        ))}
      </ReportList>
      <ReportList
        title="What to do first"
        note={fixes.total === 0 ? undefined : shortenedLine(fixes, "step")}
        empty={
          fixes.total === 0 ? "No change is waiting on you right now." : null
        }
      >
        {fixes.shown.map((fix) => (
          <FixRow
            key={`${fix.factorId}-${fix.checkId}`}
            item={printedFix(fix, audit.factors, hidden)}
          />
        ))}
      </ReportList>
    </>
  );
}
