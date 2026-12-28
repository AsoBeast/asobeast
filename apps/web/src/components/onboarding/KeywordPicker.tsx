"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  SETUP_KEYWORD_TARGET,
  type TrackedKeywordItem,
} from "@asobeast/shared";
import {
  SuggestionList,
  suggestionListState,
} from "@/components/keywords/SuggestionList";
import {
  NOTHING_TICKED,
  TRACK_SELECTED_FAILED,
  trackingSelectedMessage,
  trackSelectedLabel,
  withoutTexts,
  withTick,
} from "@/components/keywords/suggestion-selection";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsOption } from "@/components/ui/tabs";
import { addKeywords, ApiError } from "@/lib/api";
import {
  invalidateKeywordMutation,
  pickerSuggestionsOptions,
} from "@/lib/queries";
import { tryAgainIfBusy } from "@/lib/query-retry";
import { useSingleFlight } from "@/lib/single-flight";
import { activeKeywordCount } from "./setup-progress";
import {
  isPickerStrategy,
  PICKER_LABELS,
  PICKER_STRATEGIES,
  remainingToTarget,
  type PickerStrategy,
} from "./keyword-picker";

export function KeywordPicker({
  appId,
  country,
  tracked,
}: {
  appId: string;
  country: string;
  tracked: TrackedKeywordItem[];
}) {
  const queryClient = useQueryClient();
  const [strategy, setStrategy] = useState<PickerStrategy>("metadata");
  const [selected, setSelected] = useState(NOTHING_TICKED);
  const suggestions = useQuery(
    pickerSuggestionsOptions(appId, strategy, country),
  );
  const track = useMutation({
    mutationFn: (texts: string[]) =>
      tryAgainIfBusy(() => addKeywords(appId, texts, country)),
    onSuccess: (_items, texts) => {
      invalidateKeywordMutation(queryClient, appId);
      setSelected((current) => withoutTexts(current, texts));
      toast.success(trackingSelectedMessage(texts.length));
    },
    onError: (error) =>
      toast.error(
        error instanceof ApiError
          ? error.envelope.message
          : TRACK_SELECTED_FAILED,
      ),
  });
  const trackOnce = useSingleFlight(track);
  const trackedTexts = new Set(tracked.map((keyword) => keyword.text));
  const remaining = remainingToTarget(
    activeKeywordCount(tracked),
    SETUP_KEYWORD_TARGET,
  );
  const toggle = (text: string, on: boolean) =>
    setSelected((current) => withTick(current, text, on));

  return (
    <div className="flex flex-col gap-3">
      <Tabs
        value={strategy}
        onValueChange={(value) => {
          if (!isPickerStrategy(value)) return;
          setStrategy(value);
          setSelected(NOTHING_TICKED);
        }}
      >
        <TabsList scrollable>
          {PICKER_STRATEGIES.map((value) => (
            <TabsOption key={value} value={value}>
              {PICKER_LABELS[value]}
            </TabsOption>
          ))}
        </TabsList>
      </Tabs>
      <SuggestionList
        strategy={strategy}
        state={suggestionListState(suggestions)}
        trackedTexts={trackedTexts}
        action={{ kind: "select", selected, onToggle: toggle }}
        onRetry={() => void suggestions.refetch()}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          aria-disabled={selected.size === 0 || track.isPending || undefined}
          onClick={() => {
            if (selected.size > 0) trackOnce([...selected]);
          }}
        >
          {track.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
          {trackSelectedLabel(selected.size)}
        </Button>
        {remaining > 0 ? (
          <span className="text-caption text-muted-foreground">
            {`${remaining} more to reach ${SETUP_KEYWORD_TARGET}`}
          </span>
        ) : null}
      </div>
    </div>
  );
}
