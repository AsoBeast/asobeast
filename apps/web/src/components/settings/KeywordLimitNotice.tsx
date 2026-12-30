"use client";

import { useQuery } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { LocalTime } from "@/components/layout/LocalTime";
import { formatPlanLimit } from "@/lib/format";
import { budgetOptions } from "@/lib/queries";
import { keywordLimitExceededSince } from "@/lib/quota-usage";

export function KeywordLimitNotice() {
  const { data: budget } = useQuery(budgetOptions);
  const quota = budget?.quota ?? null;
  const since = keywordLimitExceededSince(quota);

  if (!quota || !since) return null;

  return (
    <Alert variant="destructive">
      <TriangleAlert />
      <AlertDescription>
        <span>Over the keyword limit since </span>
        <LocalTime value={since} form="date" />
        <span>{`. Daily checks cover the first ${formatPlanLimit(quota.keywordMarkets.limit)} keyword markets in a stable order; remove keywords or upgrade to cover the rest.`}</span>
      </AlertDescription>
    </Alert>
  );
}
