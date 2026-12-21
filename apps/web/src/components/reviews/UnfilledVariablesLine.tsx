"use client";

import type { ReviewReplyVariable } from "@asobeast/shared";
import { unfilledNotice } from "./unfilled-variables";

export function UnfilledVariablesLine({
  id,
  variables,
}: {
  id: string;
  variables: readonly ReviewReplyVariable[];
}) {
  return (
    <p id={id} aria-live="polite" className="text-caption text-warning">
      {unfilledNotice(variables)}
    </p>
  );
}
