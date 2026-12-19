import type { Store } from "@asobeast/shared";

export const unseenReplies = (apps: readonly { store: Store }[]): boolean =>
  apps.some(({ store }) => store === "APP_STORE");
