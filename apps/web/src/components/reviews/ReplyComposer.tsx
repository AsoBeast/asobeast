"use client";

import { useId, type RefObject } from "react";
import { Copy, ExternalLink } from "lucide-react";
import type { ReviewItem, ReviewReplyVariable, Store } from "@asobeast/shared";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { storeLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PostReplyDialog } from "./PostReplyDialog";
import { ReplyConfirmDialog } from "./ReplyConfirmDialog";
import { ReplyDraftControls } from "./ReplyDraftControls";
import { ReplyFooter, StoreReplyNotice } from "./ReplyStoreNotes";
import { ReplyTemplatesMenu } from "./ReplyTemplatesMenu";
import { SaveAndNextButton } from "./SaveAndNextButton";
import { StoreReplyChangedDialog } from "./StoreReplyChangedDialog";
import { UnfilledVariablesLine } from "./UnfilledVariablesLine";
import { WithdrawReplyButton } from "./WithdrawReplyButton";
import type { ReplyMeasure } from "./reply-text";
import { consoleHref, consoleLabel } from "./store-console";
import { discardNotice, markLabel } from "./store-reply-access";
import { useReplyComposer } from "./use-reply-composer";
import { useSaveAndNext } from "./use-save-and-next";

export interface ReplyComposerProps {
  appId: string;
  review: ReviewItem;
  store: Store;
  storeAppId: string;
  appName: string | null;
  onClose: () => void;
  onNext?: () => void | Promise<void>;
}

function ReplyCounter({
  id,
  measure,
  store,
}: {
  id: string;
  measure: ReplyMeasure;
  store: Store;
}) {
  const { length, limit, over } = measure;
  return (
    <p
      id={id}
      className={cn(
        "text-caption numeric",
        over ? "text-destructive" : "text-muted-foreground",
      )}
    >
      <span>{`${length} / ${limit}`}</span>
      <span aria-live="polite">
        {over
          ? ` · ${storeLabel(store)} allows at most ${limit} characters`
          : null}
      </span>
    </p>
  );
}

function ClearedReplyHint({
  text,
  saved,
  drafting,
  discardable,
}: {
  text: string;
  saved: string;
  drafting: boolean;
  discardable: boolean;
}) {
  const kept = text === "" && saved !== "" && !drafting;
  return (
    <p
      aria-live="polite"
      className="text-caption text-muted-foreground empty:hidden"
    >
      {kept
        ? `Emptying the field keeps the saved reply. ${discardable ? "Press Discard" : "Withdraw it from the store first"} to remove it.`
        : null}
    </p>
  );
}

function DiscardReplyButton({
  notice,
  disabled,
  textRef,
  onDiscard,
}: {
  notice: string;
  disabled: boolean;
  textRef: RefObject<HTMLTextAreaElement | null>;
  onDiscard: () => void;
}) {
  return (
    <ReplyConfirmDialog
      trigger={
        <Button variant="outline" size="sm" disabled={disabled}>
          Discard
        </Button>
      }
      title="Discard this reply?"
      description={`The text and the replied mark kept for this review are removed. ${notice}`}
      cancelLabel="Keep it"
      actionLabel="Discard"
      destructive
      textRef={textRef}
      onConfirm={onDiscard}
    />
  );
}

function ReplyTextField({
  textRef,
  text,
  saved,
  measure,
  unfilled,
  store,
  drafting,
  locked,
  discardable,
  onChange,
  onBlur,
}: {
  textRef: RefObject<HTMLTextAreaElement | null>;
  text: string;
  saved: string;
  measure: ReplyMeasure;
  unfilled: readonly ReviewReplyVariable[];
  store: Store;
  drafting: boolean;
  locked: boolean;
  discardable: boolean;
  onChange: (text: string) => void;
  onBlur: () => void;
}) {
  const counterId = useId();
  const unfilledId = useId();
  return (
    <div className="flex flex-col gap-1">
      <Textarea
        ref={textRef}
        autoFocus
        aria-label="Reply text"
        dir="auto"
        aria-describedby={`${counterId} ${unfilledId}`}
        aria-invalid={measure.over || undefined}
        aria-busy={drafting || undefined}
        readOnly={drafting || locked}
        value={text}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        placeholder={
          drafting
            ? "Drafting a reply…"
            : "Write the reply the store will show under this review"
        }
        className="min-h-24 bg-card"
      />
      <ReplyCounter id={counterId} measure={measure} store={store} />
      <UnfilledVariablesLine id={unfilledId} variables={unfilled} />
      <ClearedReplyHint
        text={measure.trimmed}
        saved={saved}
        drafting={drafting}
        discardable={discardable}
      />
    </div>
  );
}

export function ReplyComposer({
  appId,
  review,
  store,
  storeAppId,
  appName,
  onClose,
  onNext,
}: ReplyComposerProps) {
  const {
    text,
    setText,
    saved,
    textRef,
    measure,
    draft,
    access,
    actions,
    unfilled,
    held,
    unusable,
    busy,
    pending,
    marked,
    posted,
    saveIfChanged,
    copy,
    toggleMark,
    discard,
    storeReply,
    publish,
    retract,
  } = useReplyComposer({ appId, review, store });
  const { going, go } = useSaveAndNext(saveIfChanged, onNext);
  const consoleName = consoleLabel(store);
  const ready = access.kind === "ready";
  const { trimmed, over } = measure;

  return (
    <section aria-label="Reply to review" className="flex flex-col gap-3 pt-1">
      <StoreReplyNotice review={review} store={store} />
      <ReplyDraftControls
        review={review}
        store={store}
        busy={pending || going}
        draft={draft}
        text={text}
      />
      <ReplyTemplatesMenu
        review={review}
        store={store}
        appName={appName}
        text={text}
        busy={busy || going}
        textRef={textRef}
        onFill={setText}
      />
      <ReplyTextField
        textRef={textRef}
        text={text}
        saved={saved}
        measure={measure}
        unfilled={unfilled}
        store={store}
        drafting={draft.drafting}
        locked={going}
        discardable={actions.discard}
        onChange={setText}
        onBlur={() => void saveIfChanged().catch(() => null)}
      />
      <div className="flex flex-wrap items-center gap-2">
        {actions.post ? (
          <PostReplyDialog
            store={store}
            text={trimmed}
            label={actions.post}
            disabled={unusable}
            busy={busy}
            textRef={textRef}
            onPost={publish}
          />
        ) : null}
        <Button
          size="sm"
          variant={ready ? "outline" : "default"}
          disabled={unusable}
          onClick={() => void copy()}
        >
          <Copy />
          Copy
        </Button>
        <Button variant="outline" size="sm" asChild>
          <a
            href={consoleHref(store, storeAppId)}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink />
            Open {consoleName}
          </a>
        </Button>
        {actions.mark ? (
          <Button
            variant={ready ? "secondary" : "outline"}
            size="sm"
            disabled={held && !marked}
            aria-disabled={busy || undefined}
            onClick={toggleMark}
          >
            {markLabel(marked, ready)}
          </Button>
        ) : null}
        {actions.withdraw ? (
          <WithdrawReplyButton
            busy={busy}
            textRef={textRef}
            onWithdraw={retract}
          />
        ) : null}
        {actions.discard ? (
          <DiscardReplyButton
            notice={discardNotice(store, review.reply)}
            disabled={busy || (!review.reply && text === "")}
            textRef={textRef}
            onDiscard={discard}
          />
        ) : null}
        {onNext ? (
          <SaveAndNextButton
            written={trimmed !== ""}
            disabled={over || draft.drafting}
            going={going}
            onGo={go}
          />
        ) : null}
        <Button variant="ghost" size="sm" className="ml-auto" onClick={onClose}>
          Close
        </Button>
      </div>
      <ReplyFooter access={access} store={store} posted={posted} />
      <StoreReplyChangedDialog
        {...storeReply}
        store={store}
        text={trimmed}
        textRef={textRef}
      />
    </section>
  );
}
