import type {
  CoveragePreviewKeyword,
  CoveragePreviewTarget,
  CoverageVerdict,
  KeywordCoverageRow,
  MetadataField,
} from "@asobeast/shared";
import { formatList } from "@/lib/format";
import { METADATA_FIELD_LABELS } from "@/lib/metadata-display";

type FieldVerdict = CoverageVerdict | KeywordCoverageRow;

const unreadFields = (verdicts: readonly FieldVerdict[]): MetadataField[] => [
  ...new Set(
    verdicts.flatMap((verdict) =>
      verdict.fields
        .filter((status) => status.unread === true)
        .map((status) => status.field),
    ),
  ),
];

const unreadList = (verdicts: readonly FieldVerdict[]): string =>
  formatList(
    unreadFields(verdicts).map((field) =>
      METADATA_FIELD_LABELS[field].toLowerCase(),
    ),
  );

export function notReadLabel(verdicts: readonly FieldVerdict[]): string {
  const list = unreadList(verdicts);
  if (list === "") return "Not read";
  return `${list.charAt(0).toUpperCase()}${list.slice(1)} not read`;
}

const FIELD_PREFIX: Partial<Record<CoveragePreviewKeyword["change"], string>> =
  { lost: "Was in the", gained: "Now in the" };

const liveNotRead = (verdict: CoverageVerdict): string =>
  `Live ${unreadList([verdict])} not read`;

function coveringNote(keyword: CoveragePreviewKeyword): string {
  const lost = keyword.change === "lost";
  const verdict = lost ? keyword.live : keyword.draft;
  const fields = verdict.fields
    .filter((field) => field.covered)
    .map((field) => METADATA_FIELD_LABELS[field.field]);
  const prefix = FIELD_PREFIX[keyword.change];
  if (fields.length > 0) {
    const list = formatList(fields);
    return prefix ? `${prefix} ${list.toLowerCase()}` : list;
  }
  if (verdict.wordsSplit) return lost ? "Words were split" : "Words split";
  return "";
}

export function rowNote(keyword: CoveragePreviewKeyword): string {
  const covering = coveringNote(keyword);
  if (keyword.change === "lost" && keyword.draft.unknown === true) {
    return `${covering}, ${unreadList([keyword.draft])} not read`;
  }
  if (covering !== "") return covering;
  return keyword.live.unknown === true && keyword.draft.unknown !== true
    ? liveNotRead(keyword.live)
    : "";
}

export type TargetState = "covered" | "unknown" | "missing";

export interface TargetVerdict {
  state: TargetState;
  word: string;
  change: string | null;
}

const targetChange = ({
  live,
  draft,
}: Pick<CoveragePreviewTarget, "live" | "draft">): string | null => {
  if (live.covered !== draft.covered) {
    return live.covered ? "Was covered" : "Newly covered";
  }
  return live.unknown === true && draft.unknown !== true
    ? liveNotRead(live)
    : null;
};

export function targetVerdict(
  target: Pick<CoveragePreviewTarget, "live" | "draft">,
): TargetVerdict {
  const change = targetChange(target);
  if (target.draft.covered) {
    return { state: "covered", word: "Covered", change };
  }
  if (target.draft.unknown === true) {
    return { state: "unknown", word: notReadLabel([target.draft]), change };
  }
  return { state: "missing", word: "Not covered", change };
}
