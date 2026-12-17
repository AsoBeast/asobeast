"use client";

import { Suspense, type ReactNode } from "react";
import { useQueryState } from "nuqs";
import type { ErrorLayout } from "@/components/layout/ErrorState";
import { SectionBoundary } from "@/components/layout/SectionBoundary";
import { marketParser } from "@/lib/search-params";

interface MarketBoundaryProps {
  title?: string;
  layout?: ErrorLayout;
  children: ReactNode;
}

function MarketBoundary({ title, layout, children }: MarketBoundaryProps) {
  const [market] = useQueryState("market", marketParser);
  return (
    <SectionBoundary
      title={title}
      layout={layout}
      subject={market ?? undefined}
    >
      {children}
    </SectionBoundary>
  );
}

export function OverviewSection({
  title,
  layout,
  skeleton,
  children,
}: MarketBoundaryProps & { skeleton: ReactNode }) {
  return (
    <MarketBoundary title={title} layout={layout}>
      <Suspense fallback={skeleton}>{children}</Suspense>
    </MarketBoundary>
  );
}
