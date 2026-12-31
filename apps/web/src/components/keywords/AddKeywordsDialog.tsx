"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  isStorefront,
  KEYWORD_BULK_ADD_LIMIT,
  type Store,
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
import { invalidateKeywordMutation, keywordsOptions } from "@/lib/queries";
import { tryAgainIfBusy } from "@/lib/query-retry";
import { addedToast, newKeywords, parseKeywords } from "./keyword-entry";
import { MarketAvailabilityNotice } from "./MarketAvailabilityNotice";

const COMPARE_WITHIN_MS = 10_000;

const nullAfter = (ms: number) =>
  new Promise<null>((resolve) => setTimeout(resolve, ms, null));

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
    mutationFn: async (list: string[]) => {
      const listing = keywordsOptions(appId, market);
      const tracked = await Promise.race([
        queryClient
          .fetchQuery({ ...listing, networkMode: "always" })
          .catch(() => null),
        nullAfter(COMPARE_WITHIN_MS),
      ]);
      await tryAgainIfBusy(() => addKeywords(appId, list, market));
      await queryClient.cancelQueries({
        queryKey: listing.queryKey,
        exact: true,
      });
      return tracked && newKeywords(list, tracked).length;
    },
    onSuccess: (added, list) => {
      invalidateKeywordMutation(queryClient, appId);
      setOpen(false);
      toast.success(...addedToast(added, list.length));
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
