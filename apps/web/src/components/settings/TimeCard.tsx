"use client";

import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { InlineQueryError } from "@/components/layout/InlineQueryError";
import { LocalTime } from "@/components/layout/LocalTime";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiErrorMessage, updateTimePreference } from "@/lib/api";
import { authMeOptions, seedAuthUser } from "@/lib/queries";
import { useSingleFlight } from "@/lib/single-flight";
import { useHydrated } from "@/lib/use-hydrated";
import {
  useBrowserClock,
  useBrowserZone,
  useStoredTime,
} from "@/lib/use-viewer-zone";
import { PanelBody, SettingsPanel } from "./SettingsPanel";
import {
  clockFromSelectValue,
  clockOptions,
  clockSelectValue,
} from "./time-options";
import { ZonePicker } from "./ZonePicker";

const ZONE_ID = "time-zone";
const CLOCK_ID = "time-clock";
const SAVE_FAILED = "Could not save the time settings.";

function TimeRow({
  label,
  labelId,
  htmlFor,
  children,
}: {
  label: string;
  labelId: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-[8rem_minmax(0,1fr)] sm:items-center">
      <Label id={labelId} htmlFor={htmlFor}>
        {label}
      </Label>
      {children}
    </div>
  );
}

function TimePreview({ now }: { now: Date }) {
  const hydrated = useHydrated();
  return (
    <p className="text-body text-muted-foreground">
      <span>Times read like this: </span>
      {hydrated ? <LocalTime value={now.toISOString()} /> : null}
    </p>
  );
}

export function TimeCard() {
  const queryClient = useQueryClient();
  const account = useQuery(authMeOptions);
  const stored = useStoredTime();
  const browserZone = useBrowserZone();
  const browserClock = useBrowserClock();
  const [now] = useState(() => new Date());
  const [clockOpen, setClockOpen] = useState(false);

  const save = useMutation({
    mutationFn: updateTimePreference,
    onSuccess: async (user) => {
      await seedAuthUser(queryClient, user);
      toast.success("Saved");
    },
    onError: (error) => toast.error(apiErrorMessage(error, SAVE_FAILED)),
  });
  const saveOnce = useSingleFlight(save);
  const pending = save.isPending;

  if (!account.data && account.isError) {
    return (
      <SettingsPanel title="Time zone and clock">
        <PanelBody>
          <InlineQueryError
            message="The time settings could not be loaded."
            read={account}
          />
        </PanelBody>
      </SettingsPanel>
    );
  }

  const clock = clockSelectValue(stored.clockFormat);
  const chooseClock = (next: string) => {
    if (pending || next === clock) return;
    saveOnce({ clockFormat: clockFromSelectValue(next) });
  };

  return (
    <SettingsPanel title="Time zone and clock">
      <PanelBody className="gap-4">
        <TimeRow
          label="Time zone"
          labelId={`${ZONE_ID}-label`}
          htmlFor={ZONE_ID}
        >
          <ZonePicker
            id={ZONE_ID}
            labelId={`${ZONE_ID}-label`}
            value={stored.timeZone}
            browser={browserZone}
            now={now}
            pending={pending}
            onChange={(timeZone) => saveOnce({ timeZone })}
          />
        </TimeRow>
        <TimeRow label="Clock" labelId={`${CLOCK_ID}-label`} htmlFor={CLOCK_ID}>
          <Select
            value={clock}
            onValueChange={chooseClock}
            open={clockOpen}
            onOpenChange={(next) => setClockOpen(next && !pending)}
          >
            <SelectTrigger
              id={CLOCK_ID}
              aria-disabled={pending || undefined}
              className="w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {clockOptions(browserClock).map((option) => (
                <SelectItem
                  key={clockSelectValue(option.value)}
                  value={clockSelectValue(option.value)}
                >
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </TimeRow>
        <TimePreview now={now} />
        <p className="text-label text-faint-foreground">
          <span>
            Emails about a single alert, sent to your account address, use this
            time zone and clock, 24 hour on Automatic. Daily reports show days
            in UTC.
          </span>
        </p>
      </PanelBody>
    </SettingsPanel>
  );
}
