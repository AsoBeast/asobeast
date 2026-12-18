"use client";

import { useMutation } from "@tanstack/react-query";
import { useSingleFlight } from "@/lib/single-flight";

export function useSaveAndNext(
  onSave: () => Promise<unknown>,
  onNext?: () => void | Promise<void>,
) {
  const going = useMutation({
    mutationFn: async () => {
      await onSave();
      await onNext?.();
    },
  });
  const goOnce = useSingleFlight(going);

  return { going: going.isPending, go: () => goOnce() };
}
