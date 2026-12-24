"use client";

import { Suspense, useEffect, useId, type ReactNode } from "react";
import { SectionBoundary } from "@/components/layout/SectionBoundary";
import { Skeleton } from "@/components/ui/skeleton";

type OnSettled = (change: 1 | -1) => void;

function SectionLoading() {
  return (
    <>
      <p role="status" className="sr-only print:hidden">
        Loading this section
      </p>
      <Skeleton className="h-40 w-full print:hidden" />
      <p className="hidden text-body text-muted-foreground print:block">
        This section had not finished loading when the report was printed.
      </p>
    </>
  );
}

function SettledMark({ onSettled }: { onSettled: OnSettled }) {
  useEffect(() => {
    onSettled(1);
    return () => onSettled(-1);
  }, [onSettled]);
  return null;
}

export function ReportSection({
  title,
  failure,
  onSettled,
  children,
}: {
  title: string;
  failure: string;
  onSettled: OnSettled;
  children: ReactNode;
}) {
  const headingId = useId();
  const settled = <SettledMark onSettled={onSettled} />;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-6">
      <h2 id={headingId} className="text-title">
        {title}
      </h2>
      <SectionBoundary title={failure} after={settled}>
        <Suspense fallback={<SectionLoading />}>
          {children}
          {settled}
        </Suspense>
      </SectionBoundary>
    </section>
  );
}
