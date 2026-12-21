import { StoreConnectionsLink } from "../ReplyStoreNotes";

export function UnseenRepliesNote({ canConnect }: { canConnect: boolean }) {
  return (
    <p className="border-b border-border-subtle px-4 py-2 text-caption text-muted-foreground max-sm:px-3">
      <span>
        Replies you write in App Store Connect do not show here. Press Mark as
        replied on those reviews.
      </span>
      {canConnect ? (
        <>
          {" "}
          <StoreConnectionsLink />
        </>
      ) : null}
    </p>
  );
}
