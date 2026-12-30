"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useQueryState } from "nuqs";
import { CollapsibleCard } from "@/components/layout/CollapsibleCard";
import {
  failedRead,
  InlineQueryError,
} from "@/components/layout/InlineQueryError";
import { EmptyState } from "@/components/ui/empty-state";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { comparisonOptions, competitorsOptions } from "@/lib/queries";
import { onlyGapsParser } from "@/lib/search-params";
import { ComparisonTable } from "./ComparisonTable";
import { COMPETITOR_SECTION } from "./competitor-sections";
import { KeywordBreakdownSheet } from "./KeywordBreakdownSheet";
import { SECTION_EMPTY } from "./section-layout";
import { ComparisonBodySkeleton } from "./skeletons";

const EMPTY_LINK = "text-dense font-medium link-underline";

function ComparisonBody({ id, onlyGaps }: { id: string; onlyGaps: boolean }) {
  const read = useQuery(comparisonOptions(id, onlyGaps));
  const { data: competitors } = useSuspenseQuery(competitorsOptions(id));
  if (failedRead(read)) {
    return (
      <InlineQueryError
        message="The comparison could not be loaded."
        read={read}
      />
    );
  }
  const { data } = read;
  if (data === undefined) return <ComparisonBodySkeleton />;
  if (data.competitors.length === 0) {
    return (
      <EmptyState
        className={SECTION_EMPTY}
        title="Add a competitor to compare positions"
        body="One search serves every app, so this costs no extra store requests."
        action={
          <a href="#competitor-search" className={EMPTY_LINK}>
            Add a competitor
          </a>
        }
      />
    );
  }
  if (data.rows.length === 0) {
    return onlyGaps ? (
      <EmptyState
        className={SECTION_EMPTY}
        title="No gaps"
        body="You rank everywhere your competitors do."
      />
    ) : (
      <EmptyState
        className={SECTION_EMPTY}
        title="No comparison data yet"
        body="Track keywords and run a daily check to see positions side by side."
        action={
          <Link href={`/apps/${id}/keywords`} className={EMPTY_LINK}>
            Go to keywords
          </Link>
        }
      />
    );
  }
  return (
    <ComparisonTable
      data={data}
      competitors={competitors}
      appId={id}
      onlyGaps={onlyGaps}
    />
  );
}

export function ComparisonMatrix({ id }: { id: string }) {
  const [onlyGaps, setOnlyGaps] = useQueryState("onlyGaps", onlyGapsParser);
  return (
    <>
      <CollapsibleCard
        section={COMPETITOR_SECTION.matrix}
        title="Your position against every competitor"
        actions={
          <div className="flex items-center gap-2">
            <Switch
              id="only-gaps"
              checked={onlyGaps}
              onCheckedChange={(next) => setOnlyGaps(next ? true : null)}
            />
            <Label htmlFor="only-gaps" className="text-dense font-normal">
              Only gaps
            </Label>
          </div>
        }
      >
        <Suspense fallback={<ComparisonBodySkeleton />}>
          <ComparisonBody id={id} onlyGaps={onlyGaps} />
        </Suspense>
      </CollapsibleCard>
      <KeywordBreakdownSheet appId={id} />
    </>
  );
}
