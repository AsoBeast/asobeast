"use client";

import { useEffect, useMemo, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { catchError, type ErrorInfo } from "next/error";
import { useReportUnexpected } from "@/lib/use-report-unexpected";
import { ErrorState, type ErrorLayout } from "./ErrorState";

interface SectionBoundaryProps {
  title?: string;
  subject?: string;
  layout?: ErrorLayout;
  className?: string;
}

function useResetOnceReadable(thrown: unknown, reset: () => void): void {
  const client = useQueryClient();
  const readHash = useMemo(
    () =>
      client
        .getQueryCache()
        .getAll()
        .find((query) => query.state.error === thrown)?.queryHash,
    [client, thrown],
  );

  useEffect(() => {
    if (readHash === undefined) return;
    const cache = client.getQueryCache();
    const resetWhenRead = () => {
      if (cache.get(readHash)?.state.data !== undefined) reset();
    };
    resetWhenRead();
    return cache.subscribe(resetWhenRead);
  }, [client, readHash, reset]);
}

function useResetOnNewSubject(
  subject: string | undefined,
  reset: () => void,
): void {
  const shown = useRef(subject);
  useEffect(() => {
    if (shown.current === subject) return;
    shown.current = subject;
    reset();
  }, [subject, reset]);
}

function HiddenFailure({ error }: { error: Error }) {
  useReportUnexpected(error);
  return null;
}

function FailedSection({
  title,
  subject,
  layout,
  className,
  thrown,
  reset,
}: SectionBoundaryProps & { thrown: unknown; reset: () => void }) {
  const error = useMemo(
    () => (thrown instanceof Error ? thrown : new Error(String(thrown))),
    [thrown],
  );
  useResetOnceReadable(thrown, reset);
  useResetOnNewSubject(subject, reset);
  if (title === undefined) return <HiddenFailure error={error} />;
  return (
    <ErrorState
      error={error}
      retry={reset}
      title={title}
      layout={layout}
      className={className}
    />
  );
}

export const SectionBoundary = catchError(function SectionFailure(
  props: SectionBoundaryProps,
  { error, reset }: ErrorInfo,
) {
  return <FailedSection {...props} thrown={error} reset={reset} />;
});
