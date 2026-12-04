import type { ReactElement } from "react";
import type { ChartMarkKind } from "./change-marks";
import { CHANGE_MARKER_PROPS } from "./theme";

export const MARK_SIZE = 10;

export const ReleaseShape = () => <path d="M5 0 10 5 5 10 0 5Z" />;

export const VisualsShape = ({ surface }: { surface: string }) => (
  <circle
    cx="5"
    cy="5"
    r="3.25"
    fill={surface}
    stroke="currentColor"
    strokeWidth="2"
  />
);

const MARK_SHAPES: Record<ChartMarkKind, ReactElement> = {
  release: <ReleaseShape />,
  visuals: <VisualsShape surface="none" />,
  change: <path d="M1 8.5h8L5 1.5Z" />,
  competitorRelease: (
    <path
      d="M5 1 9 5 5 9 1 5Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    />
  ),
  spike: <path d="M5 0 6.6 3.4 10 5 6.6 6.6 5 10 3.4 6.6 0 5 3.4 3.4Z" />,
};

export function PlacedMark({
  kind,
  x,
  y,
  title,
}: {
  kind: ChartMarkKind;
  x: number;
  y: number;
  title: string;
}) {
  return (
    <g
      className="metadata-change-marker"
      data-kind={kind}
      pointerEvents="none"
      transform={`translate(${x - MARK_SIZE / 2} ${y})`}
      color={CHANGE_MARKER_PROPS.stroke}
      fill="currentColor"
    >
      <title>{title}</title>
      {MARK_SHAPES[kind]}
    </g>
  );
}

export function MarkGlyph({ kind }: { kind: ChartMarkKind }) {
  return (
    <svg
      aria-hidden
      width={MARK_SIZE}
      height={MARK_SIZE}
      viewBox="0 0 10 10"
      color={CHANGE_MARKER_PROPS.stroke}
      fill="currentColor"
      className="shrink-0"
    >
      {MARK_SHAPES[kind]}
    </svg>
  );
}
