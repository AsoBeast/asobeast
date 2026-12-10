import {
  RENEWAL_CADENCE,
  type SupportWorkspaceSummary,
} from "@asobeast/shared";
import { heldPlanLabel, stageLabel } from "@/lib/admin-stages";
import type { LabelledValue } from "@/lib/admin-support";
import {
  formatUtcDateTime,
  formatUtcMomentDate,
  TWELVE_HOUR,
} from "@/lib/format";

export function standingOf(workspace: SupportWorkspaceSummary): string {
  const stage = stageLabel(workspace.stage, workspace.plan);
  const held = workspace.stage ? heldPlanLabel(workspace.plan) : null;
  return held ? `${stage} · ${held}` : stage;
}

function subscriptionLine(
  status: string,
  workspace: SupportWorkspaceSummary,
): string {
  const words = status.replaceAll("_", " ");
  if (!workspace.billingInterval) return words;
  const cadence = RENEWAL_CADENCE[workspace.billingInterval];
  return workspace.cancelAtPeriodEnd
    ? `${words}, billed ${cadence}`
    : `${words}, renews ${cadence}`;
}

function deletionAskedBy(
  by: string,
  workspace: SupportWorkspaceSummary,
): string {
  return workspace.deletionRequestedAt
    ? `${by} on ${formatUtcMomentDate(workspace.deletionRequestedAt)}`
    : by;
}

const fact = (label: string, value: string | null | undefined) =>
  value ? [{ label, value }] : [];

export function workspaceFacts(
  workspace: SupportWorkspaceSummary,
): LabelledValue[] {
  const { storedPlan, plan, subscriptionStatus, planExpiresAt } = workspace;
  return [
    { label: "Stage", value: standingOf(workspace) },
    ...fact("Plan stored", storedPlan !== plan ? storedPlan : null),
    { label: "Created", value: formatUtcMomentDate(workspace.createdAt) },
    ...fact(
      "Trial started",
      workspace.trialStartedAt && formatUtcMomentDate(workspace.trialStartedAt),
    ),
    ...fact(
      "Trial end",
      workspace.trialEndsAt && formatUtcMomentDate(workspace.trialEndsAt),
    ),
    ...fact(
      "First paid",
      workspace.firstPaidAt && formatUtcMomentDate(workspace.firstPaidAt),
    ),
    ...fact(
      "Subscription",
      subscriptionStatus && subscriptionLine(subscriptionStatus, workspace),
    ),
    ...fact(
      workspace.cancelAtPeriodEnd ? "Cancels on" : "Period ends",
      planExpiresAt && formatUtcMomentDate(planExpiresAt),
    ),
    ...fact(
      "Suspended since",
      workspace.suspendedAt &&
        formatUtcDateTime(workspace.suspendedAt, TWELVE_HOUR),
    ),
    ...fact(
      "Deletes on",
      workspace.deletionDueAt && formatUtcMomentDate(workspace.deletionDueAt),
    ),
    ...fact(
      "Deletion asked by",
      workspace.deletionRequestedBy &&
        deletionAskedBy(workspace.deletionRequestedBy, workspace),
    ),
  ];
}
