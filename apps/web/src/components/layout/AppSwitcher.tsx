"use client";

import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { ChevronsUpDown, FolderCog, Plus } from "lucide-react";
import type { AppListItem } from "@asobeast/shared";
import { AppIcon } from "@/components/AppIcon";
import { ImportAppDialog } from "@/components/apps/ImportAppDialog";
import { ManageFoldersDialog } from "@/components/dashboard/ManageFoldersDialog";
import { Badge } from "@/components/ui/badge";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  appRouteFrom,
  equivalentSection,
  sectionHref,
} from "@/lib/app-sections";
import { storeLabel } from "@/lib/format";
import { useOpenPage } from "@/lib/offline";
import { appFoldersOptions, appsOptions } from "@/lib/queries";
import { switcherSubtitle } from "./app-switcher-label";

function appLabel(app: AppListItem): string {
  return app.name ?? "Untitled app";
}

function appMarket(app: AppListItem): string {
  return `${storeLabel(app.store)} · ${app.country.toUpperCase()}`;
}

function TriggerLabel({
  current,
  subtitle,
}: {
  current: AppListItem | undefined;
  subtitle: string;
}) {
  return (
    <>
      {current ? (
        <AppIcon src={current.iconUrl} size={24} />
      ) : (
        <span
          aria-hidden
          className="flex size-6 shrink-0 items-center justify-center rounded-md bg-sidebar-accent text-caption font-medium"
        >
          ⌘
        </span>
      )}
      <span className="grid min-w-0 flex-1 text-left leading-tight">
        <span className="truncate font-medium">
          {current ? appLabel(current) : "All apps"}
        </span>
        <span className="truncate text-caption text-muted-foreground">
          {current ? appMarket(current) : subtitle}
        </span>
      </span>
      <ChevronsUpDown className="ml-auto" />
    </>
  );
}

function ImportEntry() {
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <ImportAppDialog>
          <SidebarMenuButton size="lg" tooltip="Import app">
            <Plus />
            <span className="font-medium">Import app</span>
          </SidebarMenuButton>
        </ImportAppDialog>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

export function AppSwitcher() {
  const [open, setOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [managingFolders, setManagingFolders] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const openPage = useOpenPage();
  const { isMobile, setOpenMobile } = useSidebar();
  const { data: apps, isPending, isError } = useQuery(appsOptions);
  const { data: folders = [] } = useQuery(appFoldersOptions);

  const route = appRouteFrom(pathname);
  const current = route ? apps?.find((app) => app.id === route.id) : undefined;
  const folderIds = new Set(folders.map((folder) => folder.id));
  const uncategorizedApps = (apps ?? []).filter(
    (app) => !app.folderId || !folderIds.has(app.folderId),
  );

  function select(appId: string) {
    setOpen(false);
    if (isMobile) setOpenMobile(false);
    openPage(sectionHref(appId, equivalentSection(route?.segment ?? "")));
  }

  function renderAppItem(app: AppListItem, folderName?: string) {
    const searchValue = folderName
      ? `${appLabel(app)} ${appMarket(app)} ${folderName}`
      : `${appLabel(app)} ${appMarket(app)}`;

    return (
      <CommandItem
        key={app.id}
        value={searchValue}
        onSelect={() => select(app.id)}
      >
        <AppIcon src={app.iconUrl} size={20} />
        <span className="truncate">{appLabel(app)}</span>
        <Badge variant="secondary" className="ml-auto">
          {storeLabel(app.store)}
        </Badge>
        <Badge variant="outline">{app.country.toUpperCase()}</Badge>
      </CommandItem>
    );
  }

  if (!isPending && apps?.length === 0) return <ImportEntry />;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <SidebarMenuButton
              ref={trigger}
              size="lg"
              aria-label={
                current
                  ? `Switch app, currently ${appLabel(current)}`
                  : "Choose an app"
              }
              tooltip={current ? appLabel(current) : "All apps"}
              className="data-[state=open]:bg-sidebar-accent"
            >
              <TriggerLabel
                current={current}
                subtitle={switcherSubtitle(apps, isError)}
              />
            </SidebarMenuButton>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            aria-label="Switch app"
            side={isMobile ? "bottom" : "right"}
            className="w-72 p-0"
          >
            <Command>
              <CommandInput placeholder="Search apps…" />
              <CommandList>
                <CommandEmpty>No apps match.</CommandEmpty>
                {folders.length === 0 ? (
                  <CommandGroup heading="Apps">
                    {(apps ?? []).map((app) => renderAppItem(app))}
                  </CommandGroup>
                ) : (
                  <>
                    {folders.map((folder) => {
                      const folderApps = (apps ?? []).filter(
                        (app) => app.folderId === folder.id,
                      );
                      if (folderApps.length === 0) return null;
                      return (
                        <CommandGroup key={folder.id} heading={folder.name}>
                          {folderApps.map((app) =>
                            renderAppItem(app, folder.name),
                          )}
                        </CommandGroup>
                      );
                    })}
                    {uncategorizedApps.length > 0 ? (
                      <CommandGroup heading="Uncategorized">
                        {uncategorizedApps.map((app) =>
                          renderAppItem(app, "Uncategorized"),
                        )}
                      </CommandGroup>
                    ) : null}
                  </>
                )}
                <CommandSeparator />
                <CommandGroup>
                  <CommandItem
                    value="manage folders"
                    onSelect={() => {
                      setOpen(false);
                      setManagingFolders(true);
                    }}
                  >
                    <FolderCog />
                    <span>Manage folders</span>
                  </CommandItem>
                  <CommandItem
                    value="import app"
                    onSelect={() => {
                      setOpen(false);
                      setImporting(true);
                    }}
                  >
                    <Plus />
                    <span>Import app</span>
                  </CommandItem>
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        <ImportAppDialog
          open={importing}
          onOpenChange={setImporting}
          returnFocus={trigger}
        />
        <ManageFoldersDialog
          open={managingFolders}
          onOpenChange={setManagingFolders}
          returnFocus={trigger}
        />
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
