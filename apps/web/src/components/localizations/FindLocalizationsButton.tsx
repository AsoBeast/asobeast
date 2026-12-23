"use client";

import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, ScanSearch } from "lucide-react";
import { toast } from "sonner";
import type { AppDetail } from "@asobeast/shared";
import { Button } from "@/components/ui/button";
import { ApiError, detectAppLocalizations } from "@/lib/api";
import { pluralize } from "@/lib/format";
import {
  appDetailOptions,
  appKeys,
  invalidateLocalizationMutation,
} from "@/lib/queries";
import { queuedToast } from "@/lib/queued-toast";
import { useSingleFlight } from "@/lib/single-flight";

const FOLLOW_INTERVAL_MS = 5_000;
const FOLLOW_LIMIT_MS = 90_000;

function nothingQueued(app: AppDetail | null): string {
  if (!app) return "There is nothing new to check right now.";
  return app.delistedAt
    ? "The App Store no longer lists this app, so there is nothing to check."
    : "Every language your markets read is already listed or was checked today.";
}

export function FindLocalizationsButton({ appId }: { appId: string }) {
  const queryClient = useQueryClient();
  const [following, setFollowing] = useState(false);

  const detect = useMutation({
    mutationFn: () => detectAppLocalizations(appId),
    onSuccess: async ({ queued }) => {
      if (queued === 0) {
        const app = await queryClient
          .fetchQuery({ ...appDetailOptions(appId), staleTime: 0 })
          .catch(() => null);
        toast.info(nothingQueued(app));
        return;
      }
      queuedToast(
        "localizations",
        `Checking ${pluralize(queued, "language")} in the App Store. Detected ones appear here.`,
      );
      void queryClient.invalidateQueries({
        queryKey: appKeys.localizations(appId),
      });
      setFollowing(true);
    },
    onError: (error) =>
      toast.error(
        error instanceof ApiError
          ? error.envelope.message
          : "Could not look for localizations",
      ),
  });
  const detectOnce = useSingleFlight(detect);

  useEffect(() => {
    if (!following) return;
    const tick = setInterval(() => {
      void queryClient.invalidateQueries({
        queryKey: appKeys.localizations(appId),
      });
    }, FOLLOW_INTERVAL_MS);
    const stop = setTimeout(() => {
      setFollowing(false);
      invalidateLocalizationMutation(queryClient, appId);
    }, FOLLOW_LIMIT_MS);
    return () => {
      clearInterval(tick);
      clearTimeout(stop);
    };
  }, [following, queryClient, appId]);

  return (
    <Button
      variant="outline"
      size="sm"
      aria-disabled={detect.isPending || undefined}
      onClick={() => detectOnce()}
    >
      {detect.isPending ? <Loader2 className="animate-spin" /> : <ScanSearch />}
      Find localizations
    </Button>
  );
}
