import { useState } from "react";
import type { ViewerClock } from "@/lib/plan-choice";
import { useViewerZone } from "@/lib/use-viewer-zone";

export function useViewerClock(): ViewerClock {
  const [now] = useState(() => new Date());
  return { now, timeZone: useViewerZone() };
}
