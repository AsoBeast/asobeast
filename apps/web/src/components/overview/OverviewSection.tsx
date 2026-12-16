"use client";

import { Suspense, type ReactNode } from "react";
import { useQueryState } from "nuqs";
import type { ErrorLayout } from "@/components/layout/ErrorState";
import { SectionBoundary } from "@/components/layout/SectionBoundary";
import { marketParser } from "@/lib/search-params";

export function OverviewSection({
  title,
  layout,
  skeleton,
  children,
}: {
  title?: string;
  layout?: ErrorLayout;
  skeleton: ReactNode;
  children: ReactNode;
}) {
  const [market] = useQueryState("market", marketParser);
  return (
    <SectionBoundary
      title={title}
      layout={layout}
      subject={market ?? undefined}
    >
      <Suspense fallback={skeleton}>{children}</Suspense>
    </SectionBoundary>
  );
}
