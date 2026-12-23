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
import {
  changedReplyWords,
  isKeptChange,
  type ReplyChange,
} from "./store-reply-change";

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

export function ReplyChangedDialog({
  store,
  change,
  text,
  textRef,
  onClose,
  onKeep,
  onReplace,
}: {
  store: Store;
  change: ReplyChange | null;
  text: string;
  textRef: RefObject<HTMLTextAreaElement | null>;
  onClose: () => void;
  onKeep: () => void;
  onReplace: () => void;
}) {
  const [shown, setShown] = useState(change);
  if (change && change !== shown) setShown(change);
  if (!shown) return null;
  const words = changedReplyWords(store, shown);

  return (
    <AlertDialog
      open={change !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <AlertDialogContent
        onEscapeKeyDown={onKeep}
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
          {shown.text === null ? null : (
            <ReplyFigure
              label={
                isKeptChange(shown) ? (
                  "Saved"
                ) : (
                  <>
                    <span>In the store · </span>
                    <LocalTime value={shown.review.repliedAt ?? null} />
                  </>
                )
              }
              text={shown.text}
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
