"use client";

import { useQuery } from "@tanstack/react-query";
import { STORES, type AppFolder } from "@asobeast/shared";
import { FacetFilter } from "@/components/data-table/FacetFilter";
import {
  FilterChips,
  type FilterChip,
} from "@/components/data-table/FilterChips";
import { appFacetLabels } from "@/lib/app-facet";
import { storeLabel } from "@/lib/format";
import { appFoldersOptions, appsOptions } from "@/lib/queries";
import { ANY_TIME } from "@/lib/search-params";
import { useHydrated } from "@/lib/use-hydrated";
import {
  ReviewSortSelect,
  SinceSelect,
  StarFilter,
} from "../ReviewFilterControls";
import { ANY_APP, type ReviewQueueView } from "./queue-view";
import type { SetQueueView } from "./use-queue-view";

const STORE_OPTIONS = STORES.map((store) => ({
  value: store,
  label: storeLabel(store),
}));

const folderName = (folders: readonly AppFolder[] | undefined, id: string) =>
  folders?.find((folder) => folder.id === id)?.name ?? id;

function chipsOf(
  { app, store, folder }: ReviewQueueView,
  labels: ReadonlyMap<string, string>,
  folders: readonly AppFolder[] | undefined,
  setView: SetQueueView,
): FilterChip[] {
  return [
    ...app.map((id) => ({
      key: `app-${id}`,
      label: `App: ${labels.get(id) ?? id}`,
      onRemove: () => setView({ app: app.filter((each) => each !== id) }),
    })),
    ...(store
      ? [
          {
            key: "store",
            label: `Store: ${storeLabel(store)}`,
            onRemove: () => setView({ store: null }),
          },
        ]
      : []),
    ...(folder
      ? [
          {
            key: "folder",
            label: `Folder: ${folderName(folders, folder)}`,
            onRemove: () => setView({ folder: null }),
          },
        ]
      : []),
  ];
}

export function ReviewQueueToolbar({
  view,
  setView,
}: {
  view: ReviewQueueView;
  setView: SetQueueView;
}) {
  const hydrated = useHydrated();
  const { data: cachedApps } = useQuery(appsOptions);
  const { data: cachedFolders } = useQuery(appFoldersOptions);
  const apps = hydrated ? cachedApps : undefined;
  const folders = hydrated ? cachedFolders : undefined;
  const labels = appFacetLabels(apps, view.app);
  const bothStores = STORES.every((store) =>
    apps?.some((app) => app.store === store),
  );

  return (
    <div className="flex flex-col gap-2 border-b border-border px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <StarFilter
          score={view.score}
          onScore={(score) => setView({ score })}
        />
        <SinceSelect
          since={view.since === ANY_TIME ? null : view.since}
          onChange={(since) => setView({ since: since ?? ANY_TIME })}
        />
        <ReviewSortSelect
          sort={view.sort}
          onSort={(sort) => setView({ sort })}
        />
        {labels.size > 1 ? (
          <FacetFilter
            title="App"
            options={[...labels].map(([value, label]) => ({ value, label }))}
            selected={view.app}
            onChange={(app) => setView({ app })}
          />
        ) : null}
        {bothStores ? (
          <FacetFilter
            title="Store"
            options={STORE_OPTIONS}
            selected={view.store ? [view.store] : []}
            onChange={(stores) => setView({ store: stores.at(-1) ?? null })}
          />
        ) : null}
        {folders && folders.length > 0 ? (
          <FacetFilter
            title="Folder"
            options={folders.map(({ id, name }) => ({
              value: id,
              label: name,
            }))}
            selected={view.folder ? [view.folder] : []}
            onChange={(chosen) => setView({ folder: chosen.at(-1) ?? null })}
          />
        ) : null}
      </div>
      <FilterChips
        chips={chipsOf(view, labels, folders, setView)}
        onClearAll={() => setView(ANY_APP)}
      />
    </div>
  );
}
