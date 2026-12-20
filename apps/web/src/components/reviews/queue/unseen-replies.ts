import type { Store, StoreConnectionState } from "@asobeast/shared";

export type ListedApp = { id: string; store: Store };

export const listsAppStore = (apps: readonly ListedApp[]): boolean =>
  apps.some(({ store }) => store === "APP_STORE");

function readAppIds({ connections }: StoreConnectionState): Set<string> {
  const connection = connections.find(({ store }) => store === "APP_STORE");
  if (
    connection?.status !== "active" ||
    connection.reviewAccess !== "allowed"
  ) {
    return new Set();
  }
  return new Set(
    connection.apps
      .filter(({ state }) => state !== null && state !== "unmatched")
      .map(({ appId }) => appId),
  );
}

export function unseenReplies(
  apps: readonly ListedApp[],
  connections: StoreConnectionState | undefined,
): boolean {
  if (!connections) return false;
  const read = readAppIds(connections);
  return apps.some(({ id, store }) => store === "APP_STORE" && !read.has(id));
}
