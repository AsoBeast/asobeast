import type { ChartMark } from "./change-marks";
import { MarkGlyph } from "./mark-shapes";

export function MarkNotes({
  marks,
  date,
}: {
  marks: readonly ChartMark[];
  date: string;
}) {
  const onDay = marks.filter((mark) => mark.date === date);
  if (onDay.length === 0) return null;

  return (
    <div className="grid max-w-64 gap-1.5 border-t border-border/50 pt-1.5 text-muted-foreground">
      {onDay.map((mark) => (
        <div key={mark.kind} className="flex items-baseline gap-1.5">
          <MarkGlyph kind={mark.kind} />
          <div className="min-w-0 wrap-anywhere">
            {mark.lines.map((line, index) => (
              <p key={index}>{line}</p>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
