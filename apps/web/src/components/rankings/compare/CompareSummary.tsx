import type {
  RankingsComparison,
  RankingsComparisonSide,
} from "@asobeast/shared";
import { RankBandBar } from "@/components/charts/RankBandBar";
import { RANK_BANDS, UNRANKED_BAND } from "@/components/charts/rank-bands";
import { DeltaChip } from "@/components/ui/delta-chip";
import { GradedNumber } from "@/components/ui/graded";
import { InfoTip } from "@/components/ui/info-tip";
import {
  formatDay,
  formatDayMonth,
  formatMeasureFixed,
  formatNumber,
  pluralize,
} from "@/lib/format";
import { grade } from "@/lib/grade";
import { compareFigures, type CompareFigure } from "./compare-figures";

const COMPARE_GUIDE =
  "https://docs.asobeast.com/guides/read-rankings#compare-two-dates";

const KEY_BANDS = [...RANK_BANDS, UNRANKED_BAND];

const NO_VALUE_REASON: Record<CompareFigure["key"], string> = {
  ranked: "No keyword checked",
  top10: "No keyword checked",
  visibility: "No keyword checked",
  averagePosition: "No keyword ranked",
};

const figureText = (value: number, digits: number): string =>
  digits === 0 ? formatNumber(value) : formatMeasureFixed(value);

function substitution(side: RankingsComparisonSide): string | null {
  return side.day === null || side.day === side.requested
    ? null
    : `${formatDay(side.requested)} had no check, so ${formatDay(side.day)} is shown`;
}

function nearbyReads(
  side: RankingsComparisonSide,
  readDay: string,
): string | null {
  return side.day === null || !side.nearbyChecks
    ? null
    : `${pluralize(side.nearbyChecks, "keyword")} had no check on ${formatDay(side.day)}, so ${readDay} is shown`;
}

function DayLine({ comparison }: { comparison: RankingsComparison }) {
  const { from, to } = comparison;
  const notes = [
    substitution(from),
    nearbyReads(from, "the day after or before"),
    substitution(to),
    nearbyReads(to, "the day before"),
  ].filter((note): note is string => note !== null);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <p className="text-body font-medium">
          {from.day === null
            ? `Comparing with ${formatDay(to.day)}`
            : `Comparing ${formatDay(from.day)} with ${formatDay(to.day)}`}
        </p>
        <InfoTip
          label="How the comparison reads each day"
          title="How each day is read"
          summary="Each date reads the app's newest check on or before it. Within that day, the earlier side reads each keyword's check of the day, else the day after, else the day before; the later side reads the day, else the day before."
        >
          <p className="text-body text-muted-foreground">
            A keyword tracked after the earlier day counts as new. A keyword
            without a check near a day counts as unchecked on that side and
            stays out of its bands and figures.
          </p>
          <a
            href={COMPARE_GUIDE}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-foreground link-underline"
          >
            Read how two dates are compared
          </a>
        </InfoTip>
      </div>
      {notes.map((note) => (
        <p key={note} className="text-label text-faint-foreground">
          {note}
        </p>
      ))}
    </div>
  );
}

function sideCounts(side: RankingsComparisonSide, newKeywords: number): string {
  return [
    pluralize(side.keywords, "keyword"),
    ...(side.unchecked > 0
      ? [`${formatNumber(side.unchecked)} unchecked`]
      : []),
    ...(newKeywords > 0 ? [`${formatNumber(newKeywords)} new`] : []),
  ].join(" · ");
}

function SideBar({
  side,
  newKeywords,
}: {
  side: RankingsComparisonSide;
  newKeywords: number;
}) {
  return (
    <>
      <span className="text-label text-muted-foreground">
        {formatDayMonth(side.day ?? side.requested)}
      </span>
      {side.day === null ? (
        <span className="text-caption text-faint-foreground">
          {`No check on or before ${formatDay(side.requested)}`}
        </span>
      ) : (
        <div className="flex min-w-0 flex-col">
          <RankBandBar distribution={side.distribution} />
          <span className="numeric text-caption text-faint-foreground">
            {sideCounts(side, newKeywords)}
          </span>
        </div>
      )}
    </>
  );
}

function BandKey() {
  return (
    <ul
      aria-label="Rank bands"
      className="col-start-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-tick text-muted-foreground"
    >
      {KEY_BANDS.map((band) => (
        <li key={band.key} className="flex items-center gap-1.5">
          <span aria-hidden className={`size-2 rounded-[2px] ${band.fill}`} />
          <span>{band.label}</span>
        </li>
      ))}
    </ul>
  );
}

function FigureValue({ figure }: { figure: CompareFigure }) {
  if (figure.to === null) {
    return (
      <span
        title={NO_VALUE_REASON[figure.key]}
        className="text-metric text-faint-foreground"
      >
        n/a
      </span>
    );
  }
  const text = figureText(figure.to, figure.digits);
  return figure.key === "averagePosition" ? (
    <GradedNumber
      value={text}
      grade={grade("position", figure.to)}
      label={figure.label}
      className="text-metric"
    />
  ) : (
    <span className="numeric text-metric">{text}</span>
  );
}

function Figure({
  figure,
  since,
}: {
  figure: CompareFigure;
  since: string | null;
}) {
  return (
    <div className="flex flex-col gap-1 border-border-subtle sm:border-l sm:px-4 sm:first:border-l-0 sm:first:pl-0">
      <dt className="text-label text-muted-foreground">{figure.label}</dt>
      <dd>
        <FigureValue figure={figure} />
      </dd>
      {since === null ? null : (
        <dd className="flex items-center gap-2 text-caption text-faint-foreground">
          <span className="numeric">
            {figure.from === null
              ? "from n/a"
              : `from ${figureText(figure.from, figure.digits)}`}
          </span>
          <DeltaChip
            value={figure.change}
            polarity={figure.polarity}
            digits={figure.digits}
            period={`since ${since}`}
            form="pill"
          />
        </dd>
      )}
    </div>
  );
}

export function CompareSummary({
  comparison,
}: {
  comparison: RankingsComparison;
}) {
  const since = comparison.from.day
    ? formatDayMonth(comparison.from.day)
    : null;
  return (
    <div className="flex flex-col gap-6">
      <DayLine comparison={comparison} />
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-3">
        <SideBar side={comparison.from} newKeywords={0} />
        <SideBar side={comparison.to} newKeywords={comparison.newKeywords} />
        <BandKey />
      </div>
      <dl className="grid grid-cols-2 gap-4 border-t border-border-subtle pt-4 sm:grid-cols-4 sm:gap-0">
        {compareFigures(comparison).map((figure) => (
          <Figure key={figure.key} figure={figure} since={since} />
        ))}
      </dl>
    </div>
  );
}
