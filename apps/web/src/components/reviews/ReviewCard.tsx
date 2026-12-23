"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ReviewItem, Store } from "@asobeast/shared";
import { LocalTime, PhraseText } from "@/components/layout/LocalTime";
import { momentPart, type Phrase } from "@/lib/moment-phrase";
import { useViewerZone } from "@/lib/use-viewer-zone";
import { cn } from "@/lib/utils";
import { ReplyStateMark } from "./ReplyStateMark";
import {
  reviewActionLabel,
  reviewSubject,
  type ReviewTwin,
} from "./review-subject";

type ActionLabel = (action: string) => string;
import { translationCaption } from "./review-translation";
import { useReviewTranslation } from "./use-review-translation";

const LINK_BUTTON =
  "rounded-sm text-caption font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:pointer-events-none";

function Stars({ score }: { score: number }) {
  return (
    <span
      className="shrink-0 text-label leading-6 tracking-wide text-foreground"
      role="img"
      aria-label={`${score} out of 5 stars`}
    >
      <span aria-hidden>
        {"★".repeat(score)}
        <span className="text-faint-foreground">{"☆".repeat(5 - score)}</span>
      </span>
    </span>
  );
}

function useOverflowing<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [overflowing, setOverflowing] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () =>
      setOverflowing(node.scrollHeight > node.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return [ref, overflowing] as const;
}

function ReviewText({ text, label }: { text: string; label: ActionLabel }) {
  const [expanded, setExpanded] = useState(false);
  const [ref, overflowing] = useOverflowing<HTMLParagraphElement>();

  return (
    <div className="flex flex-col items-start gap-1">
      <p
        ref={ref}
        dir="auto"
        className={cn(
          "w-full text-body wrap-anywhere whitespace-pre-line",
          expanded ? null : "line-clamp-4",
        )}
      >
        {text}
      </p>
      {expanded || overflowing ? (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          aria-label={label(expanded ? "Show less of" : "Show more of")}
          className={LINK_BUTTON}
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      ) : null}
    </div>
  );
}

function DeveloperReply({ review }: { review: ReviewItem }) {
  if (!review.replyText) return null;
  return (
    <div className="flex flex-col gap-1 border-l-2 border-border pl-3">
      <p className="text-caption text-muted-foreground">
        <span>Developer reply</span>
        {review.repliedAt ? (
          <>
            <span> · </span>
            <LocalTime value={review.repliedAt} form="date" />
          </>
        ) : null}
      </p>
      <p dir="auto" className="text-body wrap-anywhere whitespace-pre-line">
        {review.replyText}
      </p>
    </div>
  );
}

function reviewFacts(review: ReviewItem): Phrase {
  const version = review.version ? ` · v${review.version}` : "";
  const day: Phrase = review.reviewedAt
    ? [" · ", momentPart(review.reviewedAt, "date")]
    : [];
  return [...day, version];
}

type ReviewTranslationState = ReturnType<typeof useReviewTranslation>;

function translateAction(translation: ReviewTranslationState): {
  text: string;
  lead: string | null;
} {
  if (translation.pending) return { text: "Translating…", lead: null };
  if (translation.translation) {
    return { text: "Show original", lead: "Show original of" };
  }
  if (translation.kept) {
    return { text: "Show translation", lead: "Show translation of" };
  }
  return { text: "Translate", lead: "Translate" };
}

function TranslateButton({
  translation,
  label,
}: {
  translation: ReviewTranslationState;
  label: ActionLabel;
}) {
  if (!translation.offered) return null;
  const { text, lead } = translateAction(translation);
  return (
    <button
      type="button"
      onClick={translation.toggle}
      disabled={translation.disabled}
      aria-label={lead ? label(lead) : undefined}
      className={LINK_BUTTON}
    >
      {text}
    </button>
  );
}

export function ReviewCard({
  appId,
  store,
  fallbackLanguage,
  review,
  twin,
  open = false,
  selected = false,
  identity,
  select,
  actions,
  children,
}: {
  appId: string;
  store: Store;
  fallbackLanguage: string | null;
  review: ReviewItem;
  twin?: ReviewTwin;
  open?: boolean;
  selected?: boolean;
  identity?: ReactNode;
  select?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const translation = useReviewTranslation(appId, review, fallbackLanguage);
  const shown = translation.translation;
  const title = shown ? shown.title : review.title;
  const text = shown ? shown.text : review.text;
  const zone = useViewerZone();
  const label: ActionLabel = (action) =>
    reviewActionLabel(action, review, zone, twin);
  return (
    <article
      aria-label={reviewSubject(review, zone, twin)}
      data-open={open || undefined}
      data-selected={selected || undefined}
      style={{ contentVisibility: "auto", containIntrinsicSize: "auto 8rem" }}
      className="flex flex-col gap-2 p-4 data-[open]:bg-muted data-[open]:shadow-[inset_2px_0_0_var(--foreground)] data-[selected]:bg-muted data-[selected]:shadow-[inset_2px_0_0_var(--foreground)] max-sm:px-3"
    >
      {identity}
      <div className="flex flex-wrap items-start gap-x-2.5 gap-y-1">
        {select}
        <Stars score={review.score} />
        {title ? (
          <span
            dir="auto"
            className="min-w-[40%] flex-1 text-body font-medium wrap-anywhere"
          >
            {title}
          </span>
        ) : null}
        <ReplyStateMark
          review={review}
          store={store}
          className="ml-auto leading-6"
        />
      </div>
      {text.trim() ? (
        <ReviewText
          key={shown ? "translated" : "original"}
          text={text}
          label={label}
        />
      ) : (
        <p className="text-body text-faint-foreground">No written review</p>
      )}
      {shown ? (
        <p className="text-caption text-muted-foreground">
          {translationCaption(shown.sourceLanguage)}
        </p>
      ) : null}
      <DeveloperReply review={review} />
      <div className="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-caption text-faint-foreground wrap-anywhere">
          <bdi>{review.userName ?? "Anonymous"}</bdi>
          <PhraseText phrase={reviewFacts(review)} />
        </p>
        <TranslateButton translation={translation} label={label} />
        {actions}
      </div>
      {children}
    </article>
  );
}
