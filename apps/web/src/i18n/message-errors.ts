import type { IntlError } from "next-intl";
import { reportBrowserError } from "@/lib/error-reporting";

const reported = new Set<string>();

export function reportMessageError(error: IntlError): void {
  if (reported.has(error.message)) return;
  reported.add(error.message);
  console.error(error);
  void reportBrowserError(error);
}
