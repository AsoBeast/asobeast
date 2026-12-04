"use client";

import { Diamond } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useQueryState } from "nuqs";
import { InlineQueryError } from "@/components/layout/InlineQueryError";
import { Button } from "@/components/ui/button";
import { appDetailOptions } from "@/lib/queries";
import { competitorReleasesParser } from "@/lib/search-params";
import type { CompetitorReleases } from "./use-competitor-releases";

export function CompetitorReleasesToggle({ id }: { id: string }) {
  const { data: app } = useQuery(appDetailOptions(id));
  const [shown, setShown] = useQueryState(
    "competitorReleases",
    competitorReleasesParser,
  );
  if (!app || app.competitors.length === 0) return null;
  return (
    <Button
      variant="outline"
      aria-pressed={shown}
      className="aria-pressed:bg-accent print:hidden"
      onClick={() => void setShown(!shown)}
    >
      <Diamond aria-hidden />
      <span className="max-sm:sr-only">Competitor releases</span>
    </Button>
  );
}

export function CompetitorReleasesError({
  releases,
}: {
  releases: CompetitorReleases;
}) {
  if (!releases.failed) return null;
  return (
    <InlineQueryError
      message="The competitor releases could not be loaded."
      read={releases.read}
    />
  );
}
