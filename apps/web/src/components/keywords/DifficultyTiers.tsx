"use client";

import { useQuery } from "@tanstack/react-query";
import type { KeywordDifficulty } from "@asobeast/shared";
import {
  failedRead,
  InlineQueryError,
} from "@/components/layout/InlineQueryError";
import { keywordDifficultyOptions } from "@/lib/queries";
import { difficultyTierLines, difficultyTierRows } from "./difficulty-tiers";

export function DifficultyTiers({
  keywordId,
  scoredAt,
}: {
  keywordId: string;
  scoredAt: string | null;
}) {
  const read = useQuery(keywordDifficultyOptions(keywordId, scoredAt));
  if (failedRead(read)) {
    return (
      <InlineQueryError
        message="The difficulty by tier could not be loaded."
        read={read}
      />
    );
  }
  if (!read.data) {
    return <p role="status">Loading the difficulty by tier</p>;
  }
  return read.data.tiers.length === 0 ? null : (
    <TierBreakdown difficulty={read.data} />
  );
}

function TierBreakdown({ difficulty }: { difficulty: KeywordDifficulty }) {
  const lines = difficultyTierLines(difficulty);
  return (
    <section
      aria-label="Difficulty by tier"
      className="flex w-full flex-col gap-1"
    >
      <p className="font-medium text-foreground">By tier</p>
      <dl className="grid grid-cols-[auto_auto_1fr] items-baseline gap-x-2 gap-y-1">
        {difficultyTierRows(difficulty).map((row) => (
          <div key={row.label} className="contents">
            <dt>{row.label}</dt>
            <dd className="numeric text-right font-medium text-foreground">
              {row.value}
            </dd>
            <dd className="min-w-0 wrap-anywhere">
              {row.weakest === null ? null : (
                <span>
                  <span>weakest: </span>
                  <bdi>{row.weakest.title}</bdi>
                  <span>{`, ${row.weakest.ratings}`}</span>
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {lines.length === 0 ? null : (
        <ul className="flex flex-col gap-1">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
