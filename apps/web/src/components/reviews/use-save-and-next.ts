"use client";

import { useMutation } from "@tanstack/react-query";
import { useSingleFlight } from "@/lib/single-flight";
import { useMounted } from "@/lib/use-mounted";

export function useSaveAndNext(
  onSave: () => Promise<unknown>,
  onNext?: () => void | Promise<void>,
) {
  const mounted = useMounted();
  const going = useMutation({
    mutationFn: async () => {
      await onSave();
      if (mounted.current) await onNext?.();
    },
  });
  const goOnce = useSingleFlight(going);

  return { going: going.isPending, go: () => goOnce() };
}
