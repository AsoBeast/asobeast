const PERSON_INPUTS = [
  "pointerdown",
  "keydown",
  "wheel",
  "touchstart",
] as const;

function shownSection(hash: string): Element | null {
  const section = document.getElementById(hash.slice(1));
  return section && section.getClientRects().length > 0 ? section : null;
}

function atItsPlace(section: Element): boolean {
  const { top } = section.getBoundingClientRect();
  const margin = parseFloat(getComputedStyle(section).scrollMarginTop);
  const below = document.documentElement.scrollHeight - window.innerHeight;
  const atPageEnd = window.scrollY >= below - margin;
  return (
    Math.abs(top - margin) < 1 ||
    (atPageEnd && top > margin && top < window.innerHeight)
  );
}

function holdInView(hash: string): () => void {
  const listeners = new AbortController();
  const { signal } = listeners;
  let height = 0;
  let scrolled = 0;
  const align = () => {
    shownSection(hash)?.scrollIntoView();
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

function waitForSection(
  hash: string,
  onShown: (section: Element) => void,
): () => void {
  const listeners = new AbortController();
  const arrivals = new MutationObserver(() => {
    if (window.location.hash !== hash) return stop();
    const section = shownSection(hash);
    if (!section) return;
    stop();
    onShown(section);
  });
  const stop = () => {
    arrivals.disconnect();
    listeners.abort();
  };

  arrivals.observe(document.body, { childList: true, subtree: true });
  window.addEventListener(
    "scroll",
    () => {
      if (window.scrollY > 0) stop();
    },
    { signal: listeners.signal },
  );
  return stop;
}

export function openSection(hash: string): () => void {
  let leave = () => {};
  const open = (section: Element) => {
    if (window.scrollY <= 0 || atItsPlace(section)) leave = holdInView(hash);
  };

  const section = shownSection(hash);
  if (section) open(section);
  else if (window.scrollY <= 0) leave = waitForSection(hash, open);
  return () => leave();
}

export function reopenSection({ target, defaultPrevented }: MouseEvent): void {
  const link = target instanceof Element && target.closest("a");
  const routerIgnoresIt =
    defaultPrevented && link && link.href === window.location.href;
  if (routerIgnoresIt && link.hash) shownSection(link.hash)?.scrollIntoView();
}
