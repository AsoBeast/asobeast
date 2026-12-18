"use client";

import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useSingleFlight } from "@/lib/single-flight";

export function SaveAndNextButton({
  written,
  disabled,
  onSave,
  onNext,
}: {
  written: boolean;
  disabled: boolean;
  onSave: () => Promise<unknown>;
  onNext: () => void | Promise<void>;
}) {
  const going = useMutation({
    mutationFn: async () => {
      await onSave();
      await onNext();
    },
  });
  const goOnce = useSingleFlight(going);

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={disabled}
      aria-disabled={going.isPending || undefined}
      onClick={() => goOnce()}
    >
      <span>{written ? "Save and next" : "Next review"}</span>
    </Button>
  );
}
