import { useEffect } from "react";
import { reportBrowserError, worthReporting } from "@/lib/error-reporting";

export function useReportUnexpected(error: Error & { digest?: string }): void {
  useEffect(() => {
    if (worthReporting(error)) void reportBrowserError(error);
  }, [error]);
}
