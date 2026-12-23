import Link from "next/link";
import type { ReviewItem, Store } from "@asobeast/shared";
import { storeLabel } from "@/lib/format";
import { STORE_CONNECTIONS_PATH } from "@/lib/store-connection-copy";
import { cn } from "@/lib/utils";
import { consoleLabel } from "./store-console";
import {
  PLAY_NO_WITHDRAW,
  RECONNECT_TO_WITHDRAW,
  type StoreReplyAccess,
} from "./store-reply-access";

export function StoreConnectionsLink() {
  return (
    <Link
      href={STORE_CONNECTIONS_PATH}
      className="font-medium text-foreground link-underline"
    >
      Open store connections
    </Link>
  );
}

export function ReplyFooter({
  access,
  store,
  posted,
}: {
  access: StoreReplyAccess;
  store: Store;
  posted: boolean;
}) {
  if (access.kind === "off") {
    return (
      <p className="text-caption text-muted-foreground">
        {posted
          ? `The reply posted from here is still public. Change or remove it in ${consoleLabel(store)}.`
          : `AsoBeast never writes to the store. Paste the reply in ${consoleLabel(store)}.`}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-1 text-caption">
      <p
        className={cn(
          access.kind === "forbidden" || access.kind === "rejected"
            ? "text-warning"
            : "text-muted-foreground",
        )}
      >
        {access.note}
        {access.kind === "ready" ? null : (
          <>
            {" "}
            <StoreConnectionsLink />
          </>
        )}
      </p>
      {access.kind === "ready" && posted && store === "GOOGLE_PLAY" ? (
        <p className="text-muted-foreground">{PLAY_NO_WITHDRAW}</p>
      ) : null}
      {access.kind !== "ready" && posted && store === "APP_STORE" ? (
        <p className="text-muted-foreground">{RECONNECT_TO_WITHDRAW}</p>
      ) : null}
    </div>
  );
}

export function StoreReplyNotice({
  review,
  store,
}: {
  review: ReviewItem;
  store: Store;
}) {
  if (!review.replyText || review.reply?.post) return null;
  return (
    <p className="text-caption text-muted-foreground">
      {storeLabel(store)} already shows a reply. A new text here replaces it
      once posted.
    </p>
  );
}
