"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import { returnedToTop, stopEarlyScrollRecord } from "@/lib/early-scroll";
import { forgetSectionOfFirstRoute } from "./first-route";
import { openSection, reopenSection } from "./open-section";

function documentOpenedByLink(): boolean {
  const [entry] = performance.getEntriesByType("navigation");
  return (
    entry instanceof PerformanceNavigationTiming && entry.type === "navigate"
  );
}

export function SectionArrival() {
  const pathname = usePathname();
  const documentPath = useRef<string | null>(pathname);
  const traversedTo = useRef<string | null>(null);

  useLayoutEffect(forgetSectionOfFirstRoute, []);

  useEffect(() => {
    window.addEventListener("click", reopenSection);
    return () => window.removeEventListener("click", reopenSection);
  }, []);

  useEffect(() => {
    const noteTraversal = () => {
      traversedTo.current = window.location.pathname;
    };
    window.addEventListener("popstate", noteTraversal);
    return () => window.removeEventListener("popstate", noteTraversal);
  }, []);

  useLayoutEffect(() => {
    const traversed = traversedTo.current === pathname;
    traversedTo.current = null;
    if (documentPath.current !== pathname) documentPath.current = null;
    const onDocumentLoad = documentPath.current !== null;
    const byLink = onDocumentLoad ? documentOpenedByLink() : !traversed;
    const { hash } = window.location;
    if (!byLink || !hash) return;
    if (onDocumentLoad && returnedToTop()) return;
    if (!onDocumentLoad) window.scrollTo(0, 0);
    return openSection(hash);
  }, [pathname]);

  useLayoutEffect(stopEarlyScrollRecord, []);

  return null;
}
