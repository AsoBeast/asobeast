"use client";

import { useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  KEYWORD_FIELD_IMPORT_MAX_APPS,
  type StoreConnectionApp,
} from "@asobeast/shared";
import { closeUnlessPending } from "@/components/ConfirmActionFooter";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { apiErrorMessage, startKeywordFieldBulkImport } from "@/lib/api";
import {
  bulkImportEmptyNote,
  bulkImportSelectAllLabel,
  bulkImportSubmitLabel,
  bulkImportSummary,
  keywordFieldImportChoices,
  keywordFieldImportSelectAll,
  toggleKeywordFieldChoice,
} from "@/lib/keyword-field-bulk-import";
import { invalidateKeywordFieldBulkImport } from "@/lib/queries";
import { queuedToast } from "@/lib/queued-toast";
import { useSingleFlight } from "@/lib/single-flight";

const DESCRIPTION =
  "Any keyword field typed here for the chosen apps will be replaced by what App Store Connect serves for each localization of their live version, and a localization it does not serve loses its field here. Stopping the import does not bring those fields back. The imported phrases are tracked in the markets that read them, which uses keyword room. The fields become read only and follow every release; stop importing on an app's metadata page to edit them again.";

function AppNote({
  label,
  apps,
}: {
  label: string;
  apps: StoreConnectionApp[];
}) {
  if (apps.length === 0) return null;
  return (
    <p className="text-caption text-muted-foreground">
      {`${label}: ${apps.map((app) => app.name ?? app.appId).join(", ")}`}
    </p>
  );
}

function AppChoice({
  id,
  app,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  app: StoreConnectionApp;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <li className="flex min-h-9 items-center gap-2">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onChange(next === true)}
      />
      <Label htmlFor={id} className="min-w-0 wrap-anywhere">
        {app.name ?? app.appId}
      </Label>
    </li>
  );
}

function ImportFooter({
  pending,
  count,
  onCancel,
  onImport,
}: {
  pending: boolean;
  count: number;
  onCancel: () => void;
  onImport: () => void;
}) {
  const submittable = count > 0 && count <= KEYWORD_FIELD_IMPORT_MAX_APPS;
  return (
    <DialogFooter>
      <Button
        variant="outline"
        aria-disabled={pending || undefined}
        onClick={() => {
          if (!pending) onCancel();
        }}
      >
        Cancel
      </Button>
      <Button
        aria-disabled={pending || !submittable || undefined}
        onClick={() => {
          if (!pending && submittable) onImport();
        }}
      >
        {pending ? <Loader2 className="animate-spin" /> : null}
        {pending ? "Importing…" : bulkImportSubmitLabel(count)}
      </Button>
    </DialogFooter>
  );
}

export function ImportKeywordFieldsDialog({
  apps,
}: {
  apps: StoreConnectionApp[];
}) {
  const groupId = useId();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const choices = keywordFieldImportChoices(apps);
  const { importable, following, outsideTeam } = choices;
  const start = useMutation({
    mutationFn: (appIds: string[]) => startKeywordFieldBulkImport({ appIds }),
    onSuccess: (result) => {
      invalidateKeywordFieldBulkImport(queryClient, result.started);
      setOpen(false);
      if (result.started.length > 0) {
        queuedToast("keyword fields", bulkImportSummary(result));
      } else {
        toast.info(bulkImportSummary(result));
      }
    },
  });
  const startOnce = useSingleFlight(start);
  const pending = start.isPending;
  const selected = importable.filter((app) => chosen.includes(app.appId));
  const atCap = selected.length >= KEYWORD_FIELD_IMPORT_MAX_APPS;
  const allChosen =
    importable.length > 0 &&
    selected.length ===
      Math.min(importable.length, KEYWORD_FIELD_IMPORT_MAX_APPS);
  const error = start.error
    ? apiErrorMessage(start.error, "Could not start the import")
    : null;

  function toggle(appId: string, checked: boolean) {
    setChosen((current) =>
      toggleKeywordFieldChoice(current, importable, appId, checked),
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next && !pending) {
          setChosen([]);
          start.reset();
        }
        closeUnlessPending(pending, setOpen)(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Download aria-hidden />
          Import keyword fields
        </Button>
      </DialogTrigger>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>
            Import keyword fields from App Store Connect
          </DialogTitle>
          <DialogDescription>{DESCRIPTION}</DialogDescription>
        </DialogHeader>

        <DialogBody className="gap-4">
          {importable.length === 0 ? (
            <p className="text-body text-muted-foreground">
              {bulkImportEmptyNote(choices)}
            </p>
          ) : (
            <fieldset className="flex flex-col gap-2">
              <legend className="sr-only">Apps to import</legend>
              <div className="flex min-h-9 items-center gap-2 border-b pb-2">
                <Checkbox
                  id={`${groupId}-all`}
                  checked={
                    allChosen
                      ? true
                      : selected.length > 0
                        ? "indeterminate"
                        : false
                  }
                  disabled={pending}
                  onCheckedChange={(next) =>
                    setChosen(
                      next === true
                        ? keywordFieldImportSelectAll(importable)
                        : [],
                    )
                  }
                />
                <Label htmlFor={`${groupId}-all`}>
                  {bulkImportSelectAllLabel(importable.length)}
                </Label>
              </div>
              <ul aria-label="App Store apps" className="flex flex-col">
                {importable.map((app) => (
                  <AppChoice
                    key={app.appId}
                    id={`${groupId}-${app.appId}`}
                    app={app}
                    checked={chosen.includes(app.appId)}
                    disabled={pending || (atCap && !chosen.includes(app.appId))}
                    onChange={(checked) => toggle(app.appId, checked)}
                  />
                ))}
              </ul>
              {importable.length > KEYWORD_FIELD_IMPORT_MAX_APPS ? (
                <p className="text-caption text-muted-foreground">
                  {`Import up to ${KEYWORD_FIELD_IMPORT_MAX_APPS} apps at a time, then import the rest.`}
                </p>
              ) : null}
            </fieldset>
          )}
          <AppNote label="Already importing" apps={following} />
          <AppNote label="Not in this team" apps={outsideTeam} />
          {error ? (
            <p role="alert" className="text-dense text-destructive">
              {error}
            </p>
          ) : null}
        </DialogBody>

        <ImportFooter
          pending={pending}
          count={selected.length}
          onCancel={() => setOpen(false)}
          onImport={() => startOnce(selected.map(({ appId }) => appId))}
        />
      </DialogContent>
    </Dialog>
  );
}
