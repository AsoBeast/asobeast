"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  isStorefront,
  KEYWORD_BULK_ADD_LIMIT,
  normalizeText,
  type Store,
  type TrackedKeywordItem,
} from "@asobeast/shared";
import { CountrySelect } from "@/components/CountrySelect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { addKeywords, ApiError } from "@/lib/api";
import { appKeys, invalidateKeywordMutation } from "@/lib/queries";
import { MarketAvailabilityNotice } from "./MarketAvailabilityNotice";

function parseKeywords(input: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of input.split(/[,\n]/)) {
    const text = normalizeText(part);
    if (text && !seen.has(text)) {
      seen.add(text);
      result.push(text);
    }
  }
  return result;
}

export function AddKeywordsDialog({
  appId,
  store,
  country,
  children,
}: {
  appId: string;
  store: Store;
  country: string;
  children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState("");
  const [market, setMarket] = useState(country);
  const [error, setError] = useState<string | null>(null);
  const chips = useMemo(() => parseKeywords(raw), [raw]);
  const validMarket = isStorefront(store, market);

  const mutation = useMutation({
    mutationFn: (list: string[]) => addKeywords(appId, list, market),
    onSuccess: (_tracked, list) => {
      const before = new Set(
        queryClient
          .getQueriesData<TrackedKeywordItem[]>({
            queryKey: appKeys.keywordsRoot(appId),
          })
          .flatMap(([, rows]) => rows?.map((row) => row.text) ?? []),
      );
      const added = list.filter((text) => !before.has(text)).length;
      const duplicates = list.length - added;
      invalidateKeywordMutation(queryClient, appId);
      setOpen(false);
      toast.success(`Tracking ${added} keyword${added === 1 ? "" : "s"}`, {
        description:
          duplicates > 0
            ? `${duplicates} already tracked`
            : "Positions arrive within minutes. The table updates as they land.",
      });
    },
    onError: (err) =>
      setError(
        err instanceof ApiError
          ? err.envelope.message
          : "Could not add keywords",
      ),
  });

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setMarket(country);
    } else {
      setRaw("");
      setError(null);
      mutation.reset();
    }
  }

  function submit() {
    setError(null);
    if (chips.length > KEYWORD_BULK_ADD_LIMIT) {
      setError(
        `One request may add ${KEYWORD_BULK_ADD_LIMIT} keywords, so split these ${chips.length}`,
      );
      return;
    }
    mutation.mutate(chips);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add keywords</DialogTitle>
          <DialogDescription>
            Separate phrases with commas or new lines. Each is normalized to
            lowercase and de-duplicated before tracking.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="gap-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="add-keywords-market">Market</Label>
            <CountrySelect
              id="add-keywords-market"
              store={store}
              value={market}
              onChange={setMarket}
              ariaLabel="Keyword market"
            />
            <MarketAvailabilityNotice
              appId={appId}
              store={store}
              country={market}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="add-keywords-text">Keywords</Label>
            <Textarea
              id="add-keywords-text"
              value={raw}
              onChange={(event) => {
                setRaw(event.target.value);
                setError(null);
              }}
              rows={4}
              spellCheck={false}
              autoComplete="off"
              placeholder="One phrase per line, or separated by commas"
              autoFocus
              aria-invalid={error !== null}
            />
          </div>
          {chips.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {chips.map((chip) => (
                <Badge key={chip} variant="secondary">
                  {chip}
                </Badge>
              ))}
            </div>
          ) : null}
          <p className="numeric text-caption text-muted-foreground">
            {`${chips.length} of ${KEYWORD_BULK_ADD_LIMIT} keyword${chips.length === 1 ? "" : "s"} ready`}
          </p>
          {error ? (
            <p role="alert" className="text-body text-destructive">
              {error}
            </p>
          ) : null}
        </DialogBody>

        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button
            disabled={mutation.isPending || chips.length === 0 || !validMarket}
            onClick={submit}
          >
            {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
            {mutation.isPending ? "Adding…" : "Add keywords"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
