"use client";

import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { formatMoment } from "@/lib/format";
import { useClockFormat, useViewerZone } from "@/lib/use-viewer-zone";

function now() {
  return new Date().toISOString();
}

export function usePrintedMoment() {
  const zone = useViewerZone();
  const clock = useClockFormat();
  const [printedAt, setPrintedAt] = useState(now);

  useEffect(() => {
    const stamp = () => flushSync(() => setPrintedAt(now()));
    window.addEventListener("beforeprint", stamp);
    return () => window.removeEventListener("beforeprint", stamp);
  }, []);

  return formatMoment(printedAt, zone, clock);
}
