"use client";

import { ErrorState } from "@/components/layout/ErrorState";

export default function ReportError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <ErrorState
      error={error}
      retry={retry}
      title="The report could not be loaded"
    />
  );
}
