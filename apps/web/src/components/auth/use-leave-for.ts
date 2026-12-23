"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { AuthUser } from "@asobeast/shared";
import { authMeOptions, authStatusOptions } from "@/lib/queries";
import { useHydrated } from "@/lib/use-hydrated";

export interface Leaving {
  leaving: boolean;
  heldFor: string | null;
}

export function useLeaveFor(
  destinationOf: (user: AuthUser) => string | null,
  options: typeof authMeOptions = authMeOptions,
  isHeld?: () => Promise<boolean>,
): Leaving {
  const hydrated = useHydrated();
  const { data: status } = useQuery(authStatusOptions);
  const {
    data: user,
    isRefetchError,
    fetchStatus,
  } = useQuery({
    enabled: Boolean(status?.authenticated),
    ...options,
  });
  const answerIsCurrent = !isRefetchError && fetchStatus === "idle";
  const destination =
    hydrated && user && answerIsCurrent ? destinationOf(user) : null;
  const leftFor = useRef<string | null>(null);
  const [heldFor, setHeldFor] = useState<string | null>(null);

  useEffect(() => {
    if (destination === null || leftFor.current === destination) return;
    leftFor.current = destination;
    const leave = () => window.location.replace(destination);
    if (!isHeld) {
      leave();
      return;
    }
    void isHeld().then((held) => (held ? setHeldFor(destination) : leave()));
  }, [destination, isHeld]);

  return { leaving: destination !== null, heldFor };
}
