import { CHART_MARK_KINDS, type ChartMarkKind } from "./change-marks";
import { MarkGlyph } from "./mark-shapes";
import { ANNOTATION_LINE_PROPS, PENDING_LINE_PROPS } from "./theme";

const LINE_MARKS = {
  line: { strokeWidth: 2 },
  dash: {
    strokeWidth: 2,
    strokeDasharray: PENDING_LINE_PROPS.strokeDasharray,
  },
  annotation: { strokeDasharray: ANNOTATION_LINE_PROPS.strokeDasharray },
} as const;

export interface ChartKeyItem {
  label: string;
  color: string;
  mark: keyof typeof LINE_MARKS | "square" | ChartMarkKind;
}

const isMarkKind = (mark: ChartKeyItem["mark"]): mark is ChartMarkKind =>
  CHART_MARK_KINDS.some((kind) => kind === mark);

function Mark({ color, mark }: Pick<ChartKeyItem, "color" | "mark">) {
  if (isMarkKind(mark)) return <MarkGlyph kind={mark} />;
  if (mark === "square") {
    return (
      <span
        aria-hidden
        className="size-2 rounded-[2px]"
        style={{ backgroundColor: color }}
      />
    );
  }
  return (
    <svg aria-hidden width="16" height="8" viewBox="0 0 16 8">
      <line x1="0" y1="4" x2="16" y2="4" stroke={color} {...LINE_MARKS[mark]} />
    </svg>
  );
}

export function ChartKey({
  label,
  items,
}: {
  label: string;
  items: ChartKeyItem[];
}) {
  if (items.length === 0) return null;
  return (
    <ul
      aria-label={label}
      className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-label text-muted-foreground"
    >
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <Mark color={item.color} mark={item.mark} />
          <span>{item.label}</span>
        </li>
      ))}
    </ul>
  );
}
