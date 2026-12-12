"use client";

import { useMemo, useState } from "react";
import { ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { formatZoneOffset } from "@/lib/format";
import { AUTOMATIC, zoneFilter, zoneOptions } from "./time-options";

function automaticLabel(browser: string | null, now: Date): string {
  if (browser === null) return AUTOMATIC;
  return `${AUTOMATIC} (${browser}, ${formatZoneOffset(browser, now)})`;
}

export function ZonePicker({
  id,
  labelId,
  value,
  browser,
  now,
  pending,
  onChange,
}: {
  id: string;
  labelId: string;
  value: string | null;
  browser: string | null;
  now: Date;
  pending: boolean;
  onChange: (next: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const options = useMemo(
    () => (open && browser !== null ? zoneOptions(value, browser, now) : []),
    [open, value, browser, now],
  );
  const valueId = `${id}-value`;
  const shown = value ?? automaticLabel(browser, now);

  const choose = (next: string | null) => {
    setOpen(false);
    if (next !== value) onChange(next);
  };

  return (
    <Popover open={open} onOpenChange={(next) => setOpen(next && !pending)}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-labelledby={`${labelId} ${valueId}`}
          aria-disabled={pending || undefined}
          className="w-full justify-between gap-2"
        >
          <span id={valueId} className="truncate">
            {shown}
          </span>
          <ChevronsUpDown className="size-4 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        aria-label="Choose a time zone"
        align="start"
        className="w-(--radix-popover-trigger-width) max-w-[calc(100vw-2rem)] min-w-72 p-0"
      >
        <Command filter={zoneFilter}>
          <CommandInput placeholder="Search time zones" />
          <CommandList>
            <CommandEmpty>No time zone matches.</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={option.value ?? AUTOMATIC}
                  value={option.name}
                  keywords={option.keywords}
                  data-checked={option.value === value}
                  onSelect={() => choose(option.value)}
                >
                  <span className="flex min-w-0 flex-1 items-center justify-between gap-3">
                    <span className="truncate">{option.name}</span>
                    {option.value === value ? (
                      <span className="sr-only">Current</span>
                    ) : null}
                    <span className="shrink-0 text-faint-foreground">
                      {option.offset}
                    </span>
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
