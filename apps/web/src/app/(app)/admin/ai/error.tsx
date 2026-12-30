"use client";

import { ErrorState } from "@/components/layout/ErrorState";

export default function AdminAiError({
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
      scope="admin"
      title="AI settings could not be loaded"
    />
  );
}
