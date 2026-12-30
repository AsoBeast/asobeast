"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Tag } from "lucide-react";
import {
  isKeywordTag,
  KEYWORD_TAGS_MAX,
  normalizeKeywordTag,
  type KeywordTagAction,
  type TrackedKeywordItem,
} from "@asobeast/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { bulkTagTargets, tagSuggestions } from "@/lib/keyword-tags";
import { matchesSearch } from "@/lib/search-text";

const keywordsCount = (count: number) =>
  `${count} keyword${count === 1 ? "" : "s"}`;

function showTabTarget({ key, target }: KeyboardEvent<HTMLElement>) {
  if (key === "Tab" && target instanceof Element) {
    target.scrollIntoView({ block: "nearest" });
  }
}

function roomierSide(trigger: Element | null): "top" | "bottom" {
  if (!trigger) return "top";
  const { top, bottom } = trigger.getBoundingClientRect();
  return top > window.innerHeight - bottom ? "top" : "bottom";
}

export function BulkTagPopover({
  keywords,
  marketTags,
  disabled,
  onApply,
}: {
  keywords: readonly TrackedKeywordItem[];
  marketTags: readonly string[];
  disabled: boolean;
  onApply: (
    action: KeywordTagAction,
    keywordIds: string[],
    tag: string,
  ) => void;
}) {
  const inputId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<"top" | "bottom">("top");
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const tag = normalizeKeywordTag(input);
  const valid = isKeywordTag(tag);
  const { taggable, tagged, atLimit } = bulkTagTargets(keywords, tag);
  const suggestions = tagSuggestions([], marketTags).filter((suggestion) =>
    matchesSearch([suggestion], query),
  );
  const unmatched = suggestions.length === 0;

  function apply(action: KeywordTagAction, keywordIds: string[]) {
    onApply(action, keywordIds, tag);
    setOpen(false);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next && disabled) return;
        if (next) {
          setQuery("");
          setSide(roomierSide(triggerRef.current));
        }
        setOpen(next);
      }}
    >
      <PopoverTrigger ref={triggerRef} asChild>
        <Button
          variant="outline"
          size="sm"
          aria-disabled={disabled || undefined}
        >
          <Tag />
          Tag
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side={side}
        align="start"
        aria-label="Tag keywords"
        onKeyUp={showTabTarget}
        className="max-h-(--radix-popover-content-available-height) scroll-py-2.5 gap-2 overflow-y-auto"
      >
        <Label htmlFor={inputId}>Tag to add or remove</Label>
        <Input
          id={inputId}
          className="shrink-0"
          value={input}
          onChange={(event) => {
            setInput(event.target.value);
            setQuery(event.target.value);
          }}
        />
        {unmatched ? null : (
          <div
            role="group"
            aria-label="Suggested tags"
            className="-m-0.5 flex max-h-46 min-h-7 scroll-py-0.5 flex-wrap gap-1 overflow-y-auto overscroll-contain p-0.5"
          >
            {suggestions.map((suggestion) => (
              <Button
                key={suggestion}
                type="button"
                variant="outline"
                size="xs"
                className="max-w-full"
                onClick={() => setInput(suggestion)}
              >
                <span className="truncate">{suggestion}</span>
              </Button>
            ))}
          </div>
        )}
        <p
          role="status"
          className={
            unmatched ? "text-caption text-muted-foreground" : "sr-only"
          }
        >
          {unmatched ? "No matching tags" : null}
        </p>
        {valid && atLimit.length > 0 ? (
          <p className="text-caption text-muted-foreground">
            {`Skips ${keywordsCount(atLimit.length)} at the ${KEYWORD_TAGS_MAX} tag limit: ${atLimit.join(", ")}`}
          </p>
        ) : null}
        <div className="mt-1 flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={!valid || taggable.length === 0}
            onClick={() => apply("tag", taggable)}
          >
            Add to {keywordsCount(taggable.length)}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!valid || tagged.length === 0}
            onClick={() => apply("untag", tagged)}
          >
            Remove from {keywordsCount(tagged.length)}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
