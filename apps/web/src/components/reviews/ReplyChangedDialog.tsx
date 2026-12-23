"use client";

import { useState, type ReactNode, type RefObject } from "react";
import type { Store } from "@asobeast/shared";
import { LocalTime } from "@/components/layout/LocalTime";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { changedReplyWords, isKeptChange } from "./store-reply-change";
import type { ReplyConflict } from "./use-reply-conflict";

function ReplyFigure({ label, text }: { label: ReactNode; text: string }) {
  return (
    <figure className="flex w-full flex-col gap-1 text-start">
      <figcaption className="text-caption text-muted-foreground">
        {label}
      </figcaption>
      <blockquote
        dir="auto"
        className="rounded-md border bg-muted/40 p-3 text-body wrap-anywhere whitespace-pre-line"
      >
        {text}
      </blockquote>
    </figure>
  );
}

function unseenStoreReply({
  change,
  doing,
  storeReply,
}: ReplyConflict): string | null {
  const live = change.review.replyText ?? null;
  return doing === "post" || live === storeReply ? null : live;
}

export function ReplyChangedDialog({
  store,
  conflict,
  text,
  textRef,
  onClose,
  onKeep,
  onEscape,
  onReplace,
}: {
  store: Store;
  conflict: ReplyConflict | null;
  text: string;
  textRef: RefObject<HTMLTextAreaElement | null>;
  onClose: () => void;
  onKeep: () => void;
  onEscape: () => void;
  onReplace: () => void;
}) {
  const [last, setLast] = useState(conflict);
  if (conflict && conflict !== last) setLast(conflict);
  if (!last) return null;
  const { change: shown, doing } = last;
  const kept = isKeptChange(shown);
  const words = changedReplyWords(store, shown, doing === "post");
  const inStore = kept ? unseenStoreReply(last) : shown.text;

  return (
    <AlertDialog
      open={conflict !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <AlertDialogContent
        onEscapeKeyDown={onEscape}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          textRef.current?.focus();
        }}
      >
        <AlertDialogHeader
          role="group"
          aria-label={words.title}
          tabIndex={0}
          className="outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <AlertDialogTitle>{words.title}</AlertDialogTitle>
          <AlertDialogDescription>{words.description}</AlertDialogDescription>
          {kept && shown.text !== null ? (
            <ReplyFigure label="Saved" text={shown.text} />
          ) : null}
          {inStore === null ? null : (
            <ReplyFigure
              label={
                <>
                  <span>In the store · </span>
                  <LocalTime value={shown.review.repliedAt ?? null} />
                </>
              }
              text={inStore}
            />
          )}
          <ReplyFigure label="Yours" text={text} />
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onKeep}>{words.keep}</AlertDialogCancel>
          <AlertDialogAction onClick={onReplace}>
            {words.replace}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
