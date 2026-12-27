"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

const PERSON_INPUTS = [
  "pointerdown",
  "keydown",
  "wheel",
  "touchstart",
] as const;

let followedLink: boolean | undefined;

function documentOpenedByLink(): boolean {
  const [entry] = performance.getEntriesByType("navigation");
  return (
    (entry as PerformanceNavigationTiming | undefined)?.type === "navigate"
  );
}

function takeArrival(): boolean {
  const arrived = followedLink ?? documentOpenedByLink();
  followedLink = false;
  return arrived;
}

function atItsPlace(anchor: Element): boolean {
  const { top } = anchor.getBoundingClientRect();
  const margin = parseFloat(getComputedStyle(anchor).scrollMarginTop);
  const below = document.documentElement.scrollHeight - window.innerHeight;
  const atPageEnd = window.scrollY >= below - margin;
  return (
    Math.abs(top - margin) < 1 ||
    (atPageEnd && top > margin && top < window.innerHeight)
  );
}

function holdInView(anchor: Element): () => void {
  const listeners = new AbortController();
  const { signal } = listeners;
  const { hash } = window.location;
  let height = 0;
  let scrolled = 0;
  const align = () => {
    anchor.scrollIntoView();
    height = document.body.offsetHeight;
    scrolled = window.scrollY;
  };
  const movedByPerson = () => {
    const furthestShift =
      document.body.offsetHeight === height ? 0 : window.innerHeight;
    return Math.abs(window.scrollY - scrolled) > furthestShift;
  };
  const growth = new ResizeObserver(() => {
    if (window.location.hash !== hash || movedByPerson()) release();
    else align();
  });
  const release = () => {
    growth.disconnect();
    listeners.abort();
  };
  const releaseWhenMoved = () => {
    if (movedByPerson()) release();
  };

  align();
  growth.observe(document.body);
  window.addEventListener("scroll", releaseWhenMoved, { signal });
  for (const input of PERSON_INPUTS)
    window.addEventListener(input, release, {
      capture: true,
      passive: true,
      signal,
    });
  return release;
}

export function useSettingsArrival(findAnchor: () => Element | undefined) {
  const arriving = useRef<boolean | null>(null);
  const release = useRef<(() => void) | null>(null);

  useEffect(() => {
    arriving.current ??= takeArrival();
    const anchor = arriving.current ? findAnchor() : undefined;
    if (!anchor) return;
    arriving.current = false;
    if (window.scrollY === 0 || atItsPlace(anchor))
      release.current = holdInView(anchor);
  });

  useEffect(() => () => release.current?.(), []);
}

export function SettingsArrival() {
  useLayoutEffect(() => {
    if (!window.location.hash) return;
    followedLink = true;
    window.scrollTo(0, 0);
  }, []);
  return null;
}
