const EARLY_TEXT = "asobeastEarlyText";

export const EARLY_TEXT_RECORD = `{
  const early = window.${EARLY_TEXT} = new WeakMap();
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

type EarlyText = Pick<
  HTMLTextAreaElement,
  "selectionStart" | "selectionEnd" | "selectionDirection"
> & { typed: string | null };

type EarlyTexts = {
  [EARLY_TEXT]?: WeakMap<HTMLTextAreaElement, EarlyText>;
};

export function restoreEarlyText(
  field: HTMLTextAreaElement | null,
): string | null {
  const early = field && (window as EarlyTexts)[EARLY_TEXT]?.get(field);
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
