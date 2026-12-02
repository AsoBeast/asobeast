"use client";

import { useQuery } from "@tanstack/react-query";
import type { ShelfPresence, ShelfPresencePage } from "@asobeast/shared";
import { AppIcon } from "@/components/AppIcon";
import { CollapsibleCard } from "@/components/layout/CollapsibleCard";
import {
  failedRead,
  InlineQueryError,
} from "@/components/layout/InlineQueryError";
import { EmptyState } from "@/components/ui/empty-state";
import {
  appDetailOptions,
  competitorsOptions,
  shelfPresenceOptions,
} from "@/lib/queries";
import { cn } from "@/lib/utils";
import { UNNAMED_COMPETITOR } from "./comparison-scores";
import { COMPETITOR_SECTION } from "./competitor-sections";
import { SECTION_EMPTY, SECTION_FOOTER, SECTION_SHEET } from "./section-layout";
import {
  SHELF_FOOTER,
  shelfEmptyState,
  shelfHeadline,
  shelfPageLine,
  shelfSubline,
} from "./shelf-presence";
import { ShelfPresenceSkeleton } from "./skeletons";

type Icons = ReadonlyMap<string, string | null>;

const SHELF_COLUMNS =
  "grid gap-x-8 gap-y-2 @xl/competitors:grid-cols-2 @4xl/competitors:grid-cols-3";

function ShelfPageRow({
  page,
  icons,
}: {
  page: ShelfPresencePage;
  icons: Icons;
}) {
  const line = shelfPageLine(page);
  return (
    <li className="flex min-w-0 items-start gap-2 py-1 text-dense leading-tight">
      <span aria-hidden className="mt-0.5 shrink-0">
        <AppIcon src={icons.get(page.appId) ?? page.iconUrl} size={24} />
      </span>
      <span className="flex min-w-0 flex-col">
        <bdi className="font-medium wrap-anywhere">
          {page.name ?? UNNAMED_COMPETITOR}
        </bdi>
        <span
          className={cn(
            "text-muted-foreground",
            page.position !== null && "numeric",
          )}
        >
          {line.main}
        </span>
        {line.note ? (
          <span className="text-caption text-faint-foreground">
            {line.note}
          </span>
        ) : null}
      </span>
    </li>
  );
}

function ShelfPages({
  presence,
  icons,
}: {
  presence: ShelfPresence;
  icons: Icons;
}) {
  const headline = shelfHeadline(presence.onPages, presence.pagesRead);
  const subline = shelfSubline(
    presence.onPages,
    presence.pagesRead,
    presence.asOf,
  );
  return (
    <div className={cn(SECTION_SHEET, "border-t-0")}>
      <div className="flex flex-col gap-0.5 px-(--card-spacing) pt-3">
        {headline ? <p className="text-body font-medium">{headline}</p> : null}
        {subline ? (
          <p className="text-caption text-faint-foreground">{subline}</p>
        ) : null}
      </div>
      <div className="px-2 pb-3">
        <ul
          aria-label="Pages that can recommend your app"
          className={SHELF_COLUMNS}
        >
          {presence.pages.map((page) => (
            <ShelfPageRow key={page.appId} page={page} icons={icons} />
          ))}
        </ul>
      </div>
      <p className={SECTION_FOOTER}>
        <span>{SHELF_FOOTER}</span>
      </p>
    </div>
  );
}

function ShelfBody({ id }: { id: string }) {
  const read = useQuery(shelfPresenceOptions(id));
  const appRead = useQuery(appDetailOptions(id));
  const { data: competitors } = useQuery(competitorsOptions(id));
  const failed = [read, appRead].find(failedRead);
  if (failed) {
    return (
      <InlineQueryError
        message="The pages could not be loaded."
        read={failed}
      />
    );
  }
  if (read.data === undefined || appRead.data === undefined) {
    return <ShelfPresenceSkeleton />;
  }
  const app = appRead.data;
  const empty = shelfEmptyState(read.data.pages.length, read.data.pagesRead);
  if (empty) {
    return (
      <EmptyState
        className={SECTION_EMPTY}
        title={empty.title}
        body={empty.body}
      />
    );
  }
  const icons = new Map<string, string | null>([
    [app.id, app.iconUrl],
    ...(competitors ?? []).map((item): [string, string | null] => [
      item.id,
      item.iconUrl,
    ]),
  ]);
  return <ShelfPages presence={read.data} icons={icons} />;
}

export function ShelfPresencePanel({ id }: { id: string }) {
  const { data: app } = useQuery(appDetailOptions(id));
  if (app === undefined || app.store !== "APP_STORE") return null;
  return (
    <CollapsibleCard
      section={COMPETITOR_SECTION.shelf}
      title="Pages that recommend your app"
    >
      <ShelfBody id={id} />
    </CollapsibleCard>
  );
}
