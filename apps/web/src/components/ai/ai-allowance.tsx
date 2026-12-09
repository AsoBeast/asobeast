"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UPGRADE_PATH } from "@asobeast/shared";
import { PhraseText } from "@/components/layout/LocalTime";
import { ApiError, apiErrorMessage } from "@/lib/api";
import {
  aiAllowanceRefusal,
  aiAllowanceSpent,
  aiCallsLeftText,
} from "@/lib/ai-allowance";
import { TWELVE_HOUR } from "@/lib/format";
import { phraseText } from "@/lib/moment-phrase";
import { accountPlanOptions } from "@/lib/queries";
import { useViewerZone } from "@/lib/use-viewer-zone";

function useAiUsage() {
  return useQuery(accountPlanOptions).data?.usage.aiCalls;
}

export function useAiAllowanceSpent(): boolean {
  return aiAllowanceSpent(useAiUsage());
}

export function AiCallsLeft() {
  const usage = useAiUsage();
  const text = usage ? aiCallsLeftText(usage) : null;
  if (!text) return null;
  return (
    <p className="text-caption text-muted-foreground">
      <PhraseText phrase={text} />
    </p>
  );
}

export function useAiFailureToast(): (
  error: unknown,
  fallback: string,
) => void {
  const router = useRouter();
  const zone = useViewerZone();
  return (error, fallback) => {
    const detail =
      error instanceof ApiError ? error.envelope.aiAllowance : undefined;
    if (detail) {
      toast.error(phraseText(aiAllowanceRefusal(detail), zone, TWELVE_HOUR), {
        action: detail.upgradeTo
          ? { label: "See plans", onClick: () => router.push(UPGRADE_PATH) }
          : undefined,
      });
      return;
    }
    toast.error(apiErrorMessage(error, fallback));
  };
}
