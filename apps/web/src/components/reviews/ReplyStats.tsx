"use client";

import type { ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReviewReplyStats, ReviewScoreReplies } from "@asobeast/shared";
import {
  failedRead,
  InlineQueryError,
} from "@/components/layout/InlineQueryError";
import { InfoTip } from "@/components/ui/info-tip";
import { NO_TIME } from "@/lib/format";
import {
  replyPercent,
  replyRateNote,
  replyTimeNote,
  replyTimeWords,
  starRepliesWords,
} from "./reply-stats-words";
import { REPLY_STATS_FIGURES, REPLY_STATS_ROW } from "./layout-classes";
import { ReplyStatsSkeleton } from "./skeletons";

const RATE_SUMMARY =
  "The share of reviews written in this period that have a reply. A reply in the store counts, and so does a review you marked as replied. A saved draft does not. Reviews from the last day or two lower it until you get to them. The star, version and search filters of the list do not change it.";
const TIME_SUMMARY =
  "The time between a review and its first reply, in the middle: half were faster, half slower. Reviews you only marked as replied are left out. The stores tell when a reply was last changed, so a reply edited before AsoBeast first saw it counts from that change.";

const percentWords = (
  counts: Pick<ReviewReplyStats, "reviews" | "replied">,
): string => {
  const percent = replyPercent(counts);
  return percent === null ? NO_TIME : `${percent}%`;
};

function Figure({
  label,
  info,
  value,
  note,
}: {
  label: string;
  info: ReactNode;
  value: string;
  note: string;
}) {
  return (
    <div className="flex flex-col">
      <dt className="flex items-center gap-1 text-caption text-muted-foreground">
        <span>{label}</span>
        {info}
      </dt>
      <dd className="numeric text-heading text-foreground">{value}</dd>
      <dd className="numeric text-caption text-faint-foreground">{note}</dd>
    </div>
  );
}

function StarReplies({ row }: { row: ReviewScoreReplies }) {
  return (
    <li>
      <span className="sr-only">{starRepliesWords(row)}</span>
      <span aria-hidden className="inline-flex gap-1">
        <span className="text-faint-foreground">{`${row.score}★`}</span>
        <span className="text-foreground">{percentWords(row)}</span>
      </span>
    </li>
  );
}

export function ReplyStats({
  read,
  unseenNote,
}: {
  read: UseQueryResult<ReviewReplyStats>;
  unseenNote: string | null;
}) {
  const { data } = read;
  if (failedRead(read)) {
    return (
      <div className={REPLY_STATS_ROW}>
        <InlineQueryError
          message="Could not load the reply rate."
          read={read}
        />
      </div>
    );
  }
  const note = unseenNote ? (
    <p className="text-caption text-muted-foreground">{unseenNote}</p>
  ) : null;
  if (!data) return <ReplyStatsSkeleton>{note}</ReplyStatsSkeleton>;
  if (data.reviews === 0) return null;

  return (
    <div className={REPLY_STATS_ROW}>
      <dl className={REPLY_STATS_FIGURES}>
        <Figure
          label="Reply rate"
          info={
            <InfoTip
              label="About the reply rate"
              title="Reply rate"
              summary={RATE_SUMMARY}
            />
          }
          value={percentWords(data)}
          note={replyRateNote(data)}
        />
        <Figure
          label="Usual time to reply"
          info={
            <InfoTip
              label="About the usual time to reply"
              title="Usual time to reply"
              summary={TIME_SUMMARY}
            />
          }
          value={
            data.medianReplySeconds === null
              ? "Not enough replies yet"
              : replyTimeWords(data.medianReplySeconds)
          }
          note={replyTimeNote(data.timedReplies)}
        />
      </dl>
      <ul
        aria-label="Reply rate by stars"
        className="numeric flex flex-wrap gap-x-4 gap-y-1 text-caption"
      >
        {data.byScore.map((row) => (
          <StarReplies key={row.score} row={row} />
        ))}
      </ul>
      {note}
    </div>
  );
}
