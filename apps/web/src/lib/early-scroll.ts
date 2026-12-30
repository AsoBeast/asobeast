const LEFT_THE_TOP = "asobeastLeftTheTop";

export const EARLY_SCROLL_RECORD = `addEventListener("scroll", () => {
  if (scrollY > 0) window.${LEFT_THE_TOP} = true;
}, { passive: true });`;

export function returnedToTop(): boolean {
  return window.scrollY <= 0 && LEFT_THE_TOP in window;
}
