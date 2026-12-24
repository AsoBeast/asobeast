"use client";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useQueryClient, type QueryCache } from "@tanstack/react-query";
import { catchError, type ErrorInfo } from "next/error";
import { useReportUnexpected } from "@/lib/use-report-unexpected";
import { ErrorState, type ErrorLayout } from "./ErrorState";

interface SectionBoundaryProps {
  title?: string;
  subject?: string;
  layout?: ErrorLayout;
  className?: string;
  after?: ReactNode;
}

function forgetFailedRead(cache: QueryCache, hash: string): void {
  const query = cache.get(hash);
  if (query?.state.status === "error" && query.getObserversCount() === 0) {
    cache.remove(query);
  }
}

function useFailedRead(thrown: unknown, reset: () => void): void {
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
    const stop = cache.subscribe(resetWhenRead);
    return () => {
      stop();
      forgetFailedRead(cache, readHash);
    };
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
  after,
  thrown,
  reset,
}: SectionBoundaryProps & { thrown: unknown; reset: () => void }) {
  const error = useMemo(
    () => (thrown instanceof Error ? thrown : new Error(String(thrown))),
    [thrown],
  );
  useFailedRead(thrown, reset);
  useResetOnNewSubject(subject, reset);
  if (title === undefined) return <HiddenFailure error={error} />;
  return (
    <>
      <ErrorState
        error={error}
        retry={reset}
        title={title}
        layout={layout}
        className={className}
      />
      {after}
    </>
  );
}

export const SectionBoundary = catchError(function SectionFailure(
  props: SectionBoundaryProps,
  { error, reset }: ErrorInfo,
) {
  return <FailedSection {...props} thrown={error} reset={reset} />;
});
