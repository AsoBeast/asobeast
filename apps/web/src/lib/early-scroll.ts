declare global {
  interface Window {
    asobeastEarlyScroll?: {
      place: "unmoved" | "away" | "returned";
      stop: () => void;
    };
  }
}

export const EARLY_SCROLL_RECORD = `if (location.hash) {
  const page = document.documentElement;
  const listening = new AbortController();
  const resized = new ResizeObserver(() => {
    if (early.place === "away" && page.scrollHeight <= page.clientHeight)
      early.place = "unmoved";
  });
  const early = window.asobeastEarlyScroll = {
    place: "unmoved",
    stop() {
      listening.abort();
      resized.disconnect();
    },
  };
  addEventListener("scroll", () => {
    if (scrollY > 0) {
      early.place = "away";
      resized.observe(document.body);
    } else if (early.place === "away") {
      early.place = "returned";
    }
  }, { passive: true, signal: listening.signal });
}`;

export function returnedToTop(): boolean {
  const place = window.asobeastEarlyScroll?.place ?? "unmoved";
  if (window.scrollY > 0 || place === "unmoved") return false;
  const { scrollHeight, clientHeight } = document.documentElement;
  return place === "returned" || scrollHeight > clientHeight;
}

export function stopEarlyScrollRecord(): void {
  window.asobeastEarlyScroll?.stop();
}
