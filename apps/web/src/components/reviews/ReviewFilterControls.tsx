"use client";

import { REVIEW_SORTS, type ReviewSort } from "@asobeast/shared";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { literalOf } from "@/lib/literal";
import { RATINGS_RANGES, rangeLabel, type RatingsRange } from "@/lib/ranges";

const STAR_FILTERS = [5, 4, 3, 2, 1] as const;
const STAR_TOGGLE =
  "-ml-px rounded-none first:ml-0 first:rounded-l-md last:rounded-r-md focus-visible:z-10 aria-pressed:bg-accent max-sm:flex-1";

export const ALL = "all";
export const SELECT_WIDTH =
  "w-[150px] max-sm:min-w-0 max-sm:flex-1 max-sm:basis-[40%]";

const SORT_OPTIONS: { value: ReviewSort; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "lowest", label: "Lowest first" },
];

export const SORT_WORDS: Record<ReviewSort, string> = {
  newest: "newest first",
  lowest: "lowest first",
};

export function StarFilter({
  score,
  onScore,
}: {
  score: number | null;
  onScore: (score: number | null) => void;
}) {
  return (
    <div
      className="flex max-sm:w-full"
      role="group"
      aria-label="Filter by star rating"
    >
      {STAR_FILTERS.map((star) => (
        <Button
          key={star}
          variant="outline"
          aria-pressed={score === star}
          className={STAR_TOGGLE}
          onClick={() => onScore(score === star ? null : star)}
        >
          {star}
          <span aria-hidden>{"★"}</span>
        </Button>
      ))}
    </div>
  );
}

export function SinceSelect({
  since,
  onChange,
}: {
  since: RatingsRange | null;
  onChange: (next: RatingsRange | null) => void;
}) {
  return (
    <Select
      value={since ?? ALL}
      onValueChange={(next) =>
        onChange(literalOf(RATINGS_RANGES, next) ?? null)
      }
    >
      <SelectTrigger className={SELECT_WIDTH} aria-label="Filter by date">
        <SelectValue placeholder="Any time" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>Any time</SelectItem>
        {RATINGS_RANGES.map((preset) => (
          <SelectItem key={preset} value={preset}>
            {rangeLabel(preset)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function ReviewSortSelect({
  sort,
  onSort,
}: {
  sort: ReviewSort;
  onSort: (sort: ReviewSort) => void;
}) {
  return (
    <Select
      value={sort}
      onValueChange={(next) =>
        onSort(literalOf(REVIEW_SORTS, next) ?? "newest")
      }
    >
      <SelectTrigger className={SELECT_WIDTH} aria-label="Sort reviews">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {SORT_OPTIONS.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
