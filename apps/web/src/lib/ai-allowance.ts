import {
  NO_AI_CALLS_MESSAGE,
  type AiAllowanceDetail,
  type AiCallUsage,
} from "@asobeast/shared";
import { formatNumber } from "@/lib/format";
import { momentPart, type Phrase } from "@/lib/moment-phrase";

export function aiRenewalText(resetsAt: string): Phrase {
  return ["Renews ", momentPart(resetsAt)];
}

export function aiAllowanceSpent(usage: AiCallUsage | undefined): boolean {
  return (
    usage !== undefined && usage.limit !== null && usage.used >= usage.limit
  );
}

const TRIAL_ALLOWANCE = "The trial allowance applies until the first charge.";

export function aiUsageNote(
  usage: AiCallUsage,
  trialing = false,
): Phrase | undefined {
  if (usage.limit === 0) return undefined;
  const renewal = aiRenewalText(usage.resetsAt);
  return trialing ? [...renewal, `. ${TRIAL_ALLOWANCE}`] : renewal;
}

export function aiCallsLeftText(usage: AiCallUsage): Phrase | null {
  if (usage.limit === null) return null;
  if (usage.limit === 0) return [NO_AI_CALLS_MESSAGE];
  if (aiAllowanceSpent(usage)) {
    return ["AI calls used up. ", ...aiRenewalText(usage.resetsAt)];
  }
  return [
    `${formatNumber(usage.limit - usage.used)} of ${formatNumber(usage.limit)} AI calls left this month`,
  ];
}

export function aiAllowanceRefusal(detail: AiAllowanceDetail): Phrase {
  if (detail.limit === 0) return [`${NO_AI_CALLS_MESSAGE}.`];
  return [
    `This workspace has used the ${formatNumber(detail.limit)} AI calls its plan includes this month. `,
    ...aiRenewalText(detail.resetsAt),
    ".",
  ];
}
