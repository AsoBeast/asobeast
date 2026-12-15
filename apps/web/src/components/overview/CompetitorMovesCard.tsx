"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { NO_APPS_SENTENCE, noAppsWords, utcDayOf } from "@asobeast/shared";
import { AppIcon } from "@/components/AppIcon";
import { useKeywordScope } from "@/components/app-detail/use-market";
import {
  FEED_LINK,
  FEED_ROW,
  FeedDay,
  feedDayLabel,
} from "@/components/layout/feed-row";
import {
  failedRead,
  InlineQueryError,
} from "@/components/layout/InlineQueryError";
import { PANEL_COUNT, PANEL_HEADER } from "@/components/layout/panel-classes";
import { UtcDaysNote } from "@/components/layout/UtcDaysNote";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useRemovalFocusRecovery } from "@/lib/focus-handoff";
import { formatNumber } from "@/lib/format";
import { MAIN_CONTENT_ID } from "@/lib/main-content";
import { competitorsSinceYesterdayOptions } from "@/lib/queries";
import { cn } from "@/lib/utils";
import {
  COMPETITOR_MOVES_SHOWN,
  moveCount,
  moveLine,
  movesInScope,
  type MoveLine,
} from "./competitor-moves";

const TITLE = "Competitors since yesterday";

function MoveRow({ line, today }: { line: MoveLine; today: string }) {
  return (
    <Link
      href={line.href}
      title={line.emptySearch ? NO_APPS_SENTENCE : undefined}
      className={cn(FEED_ROW, FEED_LINK)}
    >
      <FeedDay>{feedDayLabel(line.date, today)}</FeedDay>
      <span className="flex min-w-0 items-center gap-2">
        <AppIcon src={line.iconUrl} size={16} />
        <span className="min-w-0 wrap-anywhere">
          <span className="sr-only">{`${line.kindLabel}: `}</span>
          <bdi className="font-medium">{line.name}</bdi>
          <span>{line.lead}</span>
          {line.keyword === null ? null : (
            <span translate="no" className="font-medium">
              {line.keyword}
            </span>
          )}
          <span>{line.tail}</span>
          {line.emptySearch ? (
            <span className="sr-only">{`(${noAppsWords})`}</span>
          ) : null}
        </span>
      </span>
    </Link>
  );
}

function ShowAllToggle({
  expanded,
  count,
  listId,
  onToggle,
}: {
  expanded: boolean;
  count: number;
  listId: string;
  onToggle: () => void;
}) {
  const recover = useRemovalFocusRecovery<HTMLButtonElement>(MAIN_CONTENT_ID);
  return (
    <Button
      ref={recover}
      variant="link"
      size="sm"
      className="h-auto px-0 print:hidden"
      aria-expanded={expanded}
      aria-controls={listId}
      onClick={onToggle}
    >
      {expanded ? "Show fewer" : `Show all ${formatNumber(count)}`}
    </Button>
  );
}

export function CompetitorMovesCard({ id }: { id: string }) {
  const read = useQuery(competitorsSinceYesterdayOptions(id));
  const { country } = useKeywordScope(id);
  const [expanded, setExpanded] = useState(false);
  const listId = useId();

  if (failedRead(read)) {
    return (
      <Card>
        <CardHeader className={PANEL_HEADER}>
          <CardTitle asChild>
            <h2>{TITLE}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <InlineQueryError
            message="Could not load what your competitors did since yesterday."
            read={read}
            fallbackId={MAIN_CONTENT_ID}
          />
        </CardContent>
      </Card>
    );
  }
  if (read.data === undefined) return null;

  const lines = movesInScope(read.data.moves, country)
    .map((move) => moveLine(move, id))
    .filter((line): line is MoveLine => line !== null);
  if (lines.length === 0) return null;

  const today = utcDayOf(read.dataUpdatedAt);
  const cut = lines.length > COMPETITOR_MOVES_SHOWN;
  const shown = expanded ? lines : lines.slice(0, COMPETITOR_MOVES_SHOWN);

  return (
    <Card>
      <CardHeader className={PANEL_HEADER}>
        <CardTitle asChild>
          <h2>{TITLE}</h2>
        </CardTitle>
        <CardAction className={PANEL_COUNT}>
          {moveCount(lines.length)}
        </CardAction>
      </CardHeader>
      <CardContent className="px-2">
        <ul id={listId} className="flex flex-col">
          {shown.map((line) => (
            <li key={line.key}>
              <MoveRow line={line} today={today} />
            </li>
          ))}
        </ul>
      </CardContent>
      <CardFooter className="flex-wrap justify-between gap-y-1">
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span>Keyword moves compare each check with the ones before it</span>
          <UtcDaysNote />
        </span>
        {cut ? (
          <ShowAllToggle
            expanded={expanded}
            count={lines.length}
            listId={listId}
            onToggle={() => setExpanded((open) => !open)}
          />
        ) : null}
      </CardFooter>
    </Card>
  );
}
