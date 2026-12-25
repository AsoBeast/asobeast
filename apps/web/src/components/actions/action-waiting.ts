import {
  actionTitle,
  asksPossibleBrand,
  type ActionItem,
  type ActionStatus,
} from "@asobeast/shared";

export const LIVE_STATUSES: readonly ActionStatus[] = ["OPEN", "SNOOZED"];

type Waiting = Pick<ActionItem, "status" | "evidence">;

function placedEvidence({ status, evidence }: Waiting) {
  return LIVE_STATUSES.includes(status) &&
    (evidence?.rule === "keyword.add_uncovered" ||
      evidence?.rule === "keyword.push_to_top10")
    ? evidence
    : null;
}

export function takesNoField(item: Waiting): boolean {
  const { blockedBy = [], placements = [] } = placedEvidence(item) ?? {};
  return blockedBy.length > 0 && placements.length === 0;
}

export const waitsToChange = (item: Waiting): boolean =>
  placedEvidence(item)?.heldBy !== undefined || takesNoField(item);

export const actionKind = (item: ActionItem): string =>
  waitsToChange(item) && !asksPossibleBrand(item.evidence)
    ? "A keyword on hold"
    : actionTitle(item.rule, item.evidence);
