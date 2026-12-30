const TYPED_EARLY = "asobeastTypedEarly";

export const EARLY_TEXT_RECORD = `{
  const typed = window.${TYPED_EARLY} = new WeakMap();
  const record = (field) => {
    const { value, selectionStart, selectionEnd, selectionDirection } = field;
    typed.set(field, { value, selectionStart, selectionEnd, selectionDirection });
  };
  addEventListener("input", ({ target }) => {
    if (target instanceof HTMLTextAreaElement) record(target);
  }, { capture: true, passive: true });
  document.addEventListener("selectionchange", () => {
    const field = document.activeElement;
    if (typed.has(field) && typed.get(field).value === field.value) record(field);
  });
}`;

type EarlyText = Pick<
  HTMLTextAreaElement,
  "value" | "selectionStart" | "selectionEnd" | "selectionDirection"
>;

type EarlyTexts = {
  [TYPED_EARLY]?: WeakMap<HTMLTextAreaElement, EarlyText>;
};

export function restoreEarlyText(
  field: HTMLTextAreaElement | null,
): string | null {
  const typed = field && (window as EarlyTexts)[TYPED_EARLY]?.get(field);
  if (!typed) return null;
  field.value = typed.value;
  if (document.activeElement === field) {
    field.setSelectionRange(
      typed.selectionStart,
      typed.selectionEnd,
      typed.selectionDirection,
    );
  }
  return typed.value;
}
