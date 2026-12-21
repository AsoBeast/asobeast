"use client";

import { useQuery } from "@tanstack/react-query";
import { storeConnectionsOptions } from "@/lib/queries";
import { listsAppStore, unseenReplies, type ListedApp } from "./unseen-replies";

export function useUnseenReplies(apps: readonly ListedApp[]) {
  const { data: connections } = useQuery({
    ...storeConnectionsOptions,
    enabled: listsAppStore(apps),
  });
  return {
    unseen: unseenReplies(apps, connections),
    canConnect: connections?.available ?? false,
  };
}
