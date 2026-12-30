const EARLY_SCROLL = "asobeastEarlyScroll";

export const EARLY_SCROLL_RECORD = `if (location.hash) {
  const page = document.documentElement;
  const listening = new AbortController();
  const resized = new ResizeObserver(() => {
    if (early.place === "away" && page.scrollHeight <= page.clientHeight)
      early.place = "unmoved";
  });
  const early = window.${EARLY_SCROLL} = {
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

type EarlyScroll = {
  [EARLY_SCROLL]?: {
    place: "unmoved" | "away" | "returned";
    stop: () => void;
  };
};

export function returnedToTop(): boolean {
  const place = (window as EarlyScroll)[EARLY_SCROLL]?.place ?? "unmoved";
  if (window.scrollY > 0 || place === "unmoved") return false;
  const { scrollHeight, clientHeight } = document.documentElement;
  return place === "returned" || scrollHeight > clientHeight;
}

export function stopEarlyScrollRecord(): void {
  (window as EarlyScroll)[EARLY_SCROLL]?.stop();
}
