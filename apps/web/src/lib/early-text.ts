type EarlyText = Pick<
  HTMLTextAreaElement,
  "selectionStart" | "selectionEnd" | "selectionDirection"
> & { typed: string | null };

declare global {
  interface Window {
    asobeastEarlyText?: WeakMap<HTMLTextAreaElement, EarlyText>;
  }
}

export const EARLY_TEXT_RECORD = `{
  const early = window.asobeastEarlyText = new WeakMap();
  const record = (field, typed) => {
    const { selectionStart, selectionEnd, selectionDirection } = field;
    early.set(field, { typed, selectionStart, selectionEnd, selectionDirection });
  };
  const ownedByReact = (field) =>
    Object.keys(field).some((key) => key.startsWith("__react"));
  addEventListener("input", ({ target }) => {
    if (target instanceof HTMLTextAreaElement) record(target, target.value);
  }, { capture: true, passive: true });
  document.addEventListener("selectionchange", () => {
    const field = document.activeElement;
    if (field instanceof HTMLTextAreaElement && !ownedByReact(field))
      record(field, early.get(field)?.typed ?? null);
  });
}`;

export function restoreEarlyText(
  field: HTMLTextAreaElement | null,
): string | null {
  const early = field && window.asobeastEarlyText?.get(field);
  if (!early) return null;
  if (early.typed !== null) field.value = early.typed;
  if (document.activeElement === field) {
    field.setSelectionRange(
      early.selectionStart,
      early.selectionEnd,
      early.selectionDirection,
    );
  }
  return early.typed;
}
