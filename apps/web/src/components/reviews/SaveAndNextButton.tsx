"use client";

import { Button } from "@/components/ui/button";

export function SaveAndNextButton({
  written,
  disabled,
  going,
  onGo,
}: {
  written: boolean;
  disabled: boolean;
  going: boolean;
  onGo: () => void;
}) {
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={disabled}
      aria-disabled={going || undefined}
      onClick={onGo}
    >
      <span>{written ? "Save and next" : "Next review"}</span>
    </Button>
  );
}
