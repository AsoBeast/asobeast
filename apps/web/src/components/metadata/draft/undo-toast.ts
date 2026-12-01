import { toast } from "sonner";

interface UndoToastOptions {
  focus: () => HTMLElement | null;
  description?: string;
}

function focusPastToaster(target: HTMLElement | null): void {
  target?.focus();
  if (target && document.activeElement !== target) target.focus();
}

export const undoToast = (
  message: string,
  undo: () => void,
  { focus, description }: UndoToastOptions,
) =>
  toast.success(message, {
    description,
    action: {
      label: "Undo",
      onClick: () => {
        undo();
        focusPastToaster(focus());
      },
    },
  });
