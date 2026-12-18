"use client";

import { useEffect, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { useSingleFlight } from "@/lib/single-flight";

export function useSaveAndNext(
  onSave: () => Promise<unknown>,
  onNext?: () => void | Promise<void>,
) {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const going = useMutation({
    mutationFn: async () => {
      await onSave();
      if (mounted.current) await onNext?.();
    },
  });
  const goOnce = useSingleFlight(going);

  return { going: going.isPending, go: () => goOnce() };
}
