"use client";

import { useQuery } from "@tanstack/react-query";
import { INTEGRATIONS_PATH } from "@asobeast/shared";
import {
  Bell,
  LayoutDashboard,
  ListChecks,
  Megaphone,
  MessageSquareText,
  Plug,
  ScanSearch,
  Search,
  Settings,
  Trophy,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppIcon } from "@/components/AppIcon";
import { ADMIN_ENTRY } from "@/components/admin/admin-links";
import { useAuth } from "@/components/auth/use-auth";
import { WHATS_NEW_LABEL, WHATS_NEW_PATH } from "./WhatsNewMenuItem";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { storeLabel } from "@/lib/format";
import {
  APP_SECTIONS,
  appRouteFrom,
  equivalentSection,
  REPORT_SEGMENT,
  sectionHref,
} from "@/lib/app-sections";
import { useOpenPage } from "@/lib/offline";
import { appsOptions } from "@/lib/queries";

const GENERAL = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/actions", label: "Action Center", icon: ListChecks },
  { href: "/alerts", label: "Alerts", icon: Bell },
  { href: "/reviews", label: "Reviews", icon: MessageSquareText },
  { href: "/charts", label: "Top charts", icon: Trophy },
  { href: "/inspect", label: "Keyword inspector", icon: ScanSearch },
  { href: INTEGRATIONS_PATH, label: "Integrations", icon: Plug },
  { href: WHATS_NEW_PATH, label: WHATS_NEW_LABEL, icon: Megaphone },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const openPage = useOpenPage();
  const pathname = usePathname();
  const route = appRouteFrom(pathname);
  const appId = route?.id;
  const { data: apps } = useQuery({ ...appsOptions, enabled: open });
  const { isOperator } = useAuth();
  const general = isOperator ? [...GENERAL, ADMIN_ENTRY] : GENERAL;

  const openRef = useRef(open);

  const handleOpenChange = useCallback((next: boolean) => {
    openRef.current = next;
    setOpen(next);
    if (!next) {
      setQuery("");
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        handleOpenChange(!openRef.current);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [handleOpenChange]);

  const go = useCallback(
    (href: string) => {
      handleOpenChange(false);
      openPage(href);
    },
    [handleOpenChange, openPage],
  );

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Open command palette"
            onClick={() => handleOpenChange(true)}
          >
            <Search />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Search — ⌘ K</TooltipContent>
      </Tooltip>

      <CommandDialog
        open={open}
        onOpenChange={handleOpenChange}
        title="Command palette"
        description="Jump to an app, a section or a page."
      >
        <Command>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder="Search apps and sections…"
          />
          <CommandList>
            <CommandEmpty>No matches.</CommandEmpty>

            {apps && apps.length > 0 ? (
              <CommandGroup heading="Apps">
                {apps.map((item) => (
                  <CommandItem
                    key={item.id}
                    value={`${item.name ?? "Untitled app"} ${storeLabel(item.store)} ${item.country}`}
                    onSelect={() =>
                      go(
                        sectionHref(
                          item.id,
                          equivalentSection(route?.segment ?? ""),
                        ),
                      )
                    }
                  >
                    <AppIcon src={item.iconUrl} size={20} />
                    <span className="truncate">
                      {item.name ?? "Untitled app"}
                    </span>
                    <Badge variant="secondary" className="ml-auto">
                      {storeLabel(item.store)}
                    </Badge>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}

            {appId ? (
              <CommandGroup heading="Sections">
                {APP_SECTIONS.map((section) => (
                  <CommandItem
                    key={section.segment || "overview"}
                    value={`section ${section.label}`}
                    onSelect={() => go(sectionHref(appId, section.segment))}
                  >
                    {section.label}
                  </CommandItem>
                ))}
                {apps?.some(({ id }) => id === appId) ? (
                  <CommandItem
                    value="section Full report"
                    onSelect={() => go(sectionHref(appId, REPORT_SEGMENT))}
                  >
                    Full report
                  </CommandItem>
                ) : null}
              </CommandGroup>
            ) : null}

            <CommandGroup heading="General">
              {general.map((entry) => (
                <CommandItem
                  key={entry.href}
                  value={entry.label}
                  onSelect={() => go(entry.href)}
                >
                  <entry.icon />
                  {entry.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
