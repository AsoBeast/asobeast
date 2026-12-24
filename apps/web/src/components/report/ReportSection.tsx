"use client";

import { Suspense, useId, type ReactNode } from "react";
import { SectionBoundary } from "@/components/layout/SectionBoundary";
import { Skeleton } from "@/components/ui/skeleton";

function SectionLoading() {
  return (
    <>
      <Skeleton className="h-40 w-full print:hidden" />
      <p className="hidden text-body text-muted-foreground print:block">
        This section had not finished loading when the report was printed.
      </p>
    </>
  );
}

export function ReportSection({
  title,
  failure,
  children,
}: {
  title: string;
  failure: string;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <h2 id={headingId} className="text-title">
        {title}
      </h2>
      <SectionBoundary title={failure}>
        <Suspense fallback={<SectionLoading />}>{children}</Suspense>
      </SectionBoundary>
    </section>
  );
}
