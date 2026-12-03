"use client";

import { Suspense } from "react";
import { CompareBody } from "./CompareBody";
import { CompareSkeleton } from "./CompareSkeleton";
import { useCompareDays } from "./use-compare-days";

export function ComparePanel({
  id,
  country,
}: {
  id: string;
  country: string | undefined;
}) {
  const { days } = useCompareDays();
  return (
    <Suspense fallback={<CompareSkeleton />}>
      <CompareBody id={id} days={days} country={country} />
    </Suspense>
  );
}
