"use client";

import { useRef, useState, type ReactNode } from "react";
import { useQueryStates } from "nuqs";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Folder, FolderCog, LayoutGrid, Rows3 } from "lucide-react";
import { STORES } from "@asobeast/shared";
import { SearchInput } from "@/components/data-table/SearchInput";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsOption } from "@/components/ui/tabs";
import { VisibilityHelp } from "@/components/visibility/VisibilityHelp";
import { formatNumber, storeLabel } from "@/lib/format";
import { appFoldersOptions, portfolioOptions } from "@/lib/queries";
import {
  appListParsers,
  appSortParser,
  appStoreParser,
  appViewParser,
  type AppSort,
} from "@/lib/search-params";
import { ManageFoldersDialog } from "./ManageFoldersDialog";

const SEARCH_MIN_APPS = 6;

const EVERY_STORE = "all";

const SORT_LABELS: Record<AppSort, string> = {
  visibility: "Visibility",
  change: "7 day change",
  top10: "Keywords in top 10",
  rating: "Rating",
  actions: "Open actions",
  name: "Name",
  updated: "Last collected",
};

export function AppsToolbar({ columns }: { columns: ReactNode }) {
  const { data } = useSuspenseQuery(portfolioOptions);
  const { data: folders = [] } = useQuery(appFoldersOptions);
  const [manageOpen, setManageOpen] = useState(false);
  const folderTriggerRef = useRef<HTMLButtonElement>(null);
  const [{ q, sort, view, store, folder }, setList] =
    useQueryStates(appListParsers);
  const counts = STORES.map((each) => ({
    store: each,
    apps: data.apps.filter((app) => app.store === each).length,
  })).filter(({ apps }) => apps > 0);

  const selectedFolder = folders.find((f) => f.id === folder);
  const folderLabel =
    folder === "none"
      ? "Uncategorized"
      : selectedFolder
        ? selectedFolder.name
        : "All folders";

  return (
    <>
      {counts.length > 1 ? (
        <Tabs
          value={store ?? EVERY_STORE}
          onValueChange={(next) =>
            void setList({ store: appStoreParser.parse(next) })
          }
        >
          <TabsList aria-label="Store">
            <TabsOption value={EVERY_STORE}>
              <span>All</span>
              <span className="numeric text-muted-foreground">
                {formatNumber(data.apps.length)}
              </span>
            </TabsOption>
            {counts.map(({ store: each, apps }) => (
              <TabsOption key={each} value={each}>
                <span>{storeLabel(each)}</span>
                <span className="numeric text-muted-foreground">
                  {formatNumber(apps)}
                </span>
              </TabsOption>
            ))}
          </TabsList>
        </Tabs>
      ) : null}
      <Select
        value={folder ?? "all"}
        onValueChange={(next) => {
          if (next === "manage") {
            setManageOpen(true);
          } else {
            void setList({ folder: next === "all" ? null : next });
          }
        }}
      >
        <SelectTrigger
          ref={folderTriggerRef}
          size="sm"
          aria-label={`Folder: ${folderLabel}`}
          className="h-8"
        >
          <Folder
            className="h-3.5 w-3.5 text-muted-foreground"
            aria-hidden="true"
          />
          <SelectValue>
            <span>{folderLabel}</span>
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">
            <span>All folders</span>
          </SelectItem>
          <SelectItem value="none">
            <span>Uncategorized</span>
          </SelectItem>
          {folders.map((f) => (
            <SelectItem key={f.id} value={f.id}>
              <span>{f.name}</span>
            </SelectItem>
          ))}
          <SelectItem value="manage">
            <FolderCog className="h-3.5 w-3.5 text-muted-foreground" />
            <span>Manage folders…</span>
          </SelectItem>
        </SelectContent>
      </Select>
      <ManageFoldersDialog
        open={manageOpen}
        onOpenChange={setManageOpen}
        returnFocus={folderTriggerRef}
      />
      <VisibilityHelp />
      {data.apps.length > SEARCH_MIN_APPS || q !== "" ? (
        <SearchInput
          label="Search apps"
          value={q}
          onSearch={(next, options) => void setList({ q: next }, options)}
        />
      ) : null}
      {view === "cards" ? (
        <Select
          value={sort}
          onValueChange={(next) =>
            void setList({ sort: appSortParser.parse(next), dir: null })
          }
        >
          <SelectTrigger size="sm" aria-label="Sort by">
            <SelectValue>{SORT_LABELS[sort]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {Object.entries(SORT_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
      {columns}
      <Tabs
        value={view}
        onValueChange={(next) =>
          void setList({ view: appViewParser.parse(next) })
        }
      >
        <TabsList>
          <TabsOption value="table" aria-label="Table">
            <Rows3 aria-hidden />
          </TabsOption>
          <TabsOption value="cards" aria-label="Cards">
            <LayoutGrid aria-hidden />
          </TabsOption>
        </TabsList>
      </Tabs>
    </>
  );
}
