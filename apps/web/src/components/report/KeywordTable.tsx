import type { TrackedKeywordItem } from "@asobeast/shared";
import { DeltaChip } from "@/components/ui/delta-chip";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { lostPosition, staleCheckDay } from "@/lib/keyword-checks";
import { scoreValue } from "@/lib/keyword-scores";
import { PositionFigure, ScoreFigure } from "./report-cells";
import { ReportBlock } from "./ReportBlock";
import { shortenedLine, type Shortened } from "./report-lists";

export const KEYWORD_CELL =
  "min-w-32 font-medium whitespace-normal wrap-anywhere";

export function KeywordTable({
  title,
  list,
  today,
}: {
  title: string;
  list: Shortened<TrackedKeywordItem>;
  today: string;
}) {
  return (
    <ReportBlock title={title} note={shortenedLine(list, "keyword")}>
      <Table density="compact" scrollLabel={title} scrollFocus="overflow">
        <TableCaption className="sr-only">{title}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Keyword</TableHead>
            <TableHead numeric>Position</TableHead>
            <TableHead numeric>7 days</TableHead>
            <TableHead numeric>Popularity</TableHead>
            <TableHead numeric>Difficulty</TableHead>
            <TableHead numeric>Opportunity</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.shown.map((keyword) => (
            <TableRow key={keyword.keywordId}>
              <TableCell translate="no" dir="auto" className={KEYWORD_CELL}>
                <span>{keyword.text}</span>
              </TableCell>
              <TableCell numeric>
                <PositionFigure
                  position={keyword.latestPosition}
                  depth={keyword.latestDepth}
                  resultCount={keyword.latestResultCount}
                  lost={lostPosition(keyword)}
                  staleOn={staleCheckDay(keyword, today)}
                />
              </TableCell>
              <TableCell numeric>
                <DeltaChip value={keyword.positionDelta7d} period="in 7 days" />
              </TableCell>
              <TableCell numeric>
                <ScoreFigure
                  metric="popularity"
                  label="Popularity"
                  value={scoreValue(keyword, "traffic")}
                />
              </TableCell>
              <TableCell numeric>
                <ScoreFigure
                  metric="difficulty"
                  label="Difficulty"
                  value={scoreValue(keyword, "difficulty")}
                />
              </TableCell>
              <TableCell numeric>
                <ScoreFigure
                  metric="opportunity"
                  label="Opportunity"
                  value={scoreValue(keyword, "opportunity")}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </ReportBlock>
  );
}
