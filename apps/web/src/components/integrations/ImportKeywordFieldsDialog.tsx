"use client";

import { useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { StoreConnectionApp } from "@asobeast/shared";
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
  bulkImportSubmitLabel,
  bulkImportSummary,
  keywordFieldImportChoices,
} from "@/lib/keyword-field-bulk-import";
import { invalidateKeywordFieldBulkImport } from "@/lib/queries";

const DESCRIPTION =
  "The chosen apps take the keyword field of every localization their live version serves. Their phrases are tracked in the markets that read them, which uses keyword room, and a localization App Store Connect does not serve loses its field here. The fields become read only and follow every release; stop importing on an app's metadata page to edit them again.";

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

export function ImportKeywordFieldsDialog({
  apps,
}: {
  apps: StoreConnectionApp[];
}) {
  const groupId = useId();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const { importable, following } = keywordFieldImportChoices(apps);
  const start = useMutation({
    mutationFn: (appIds: string[]) => startKeywordFieldBulkImport({ appIds }),
    onSuccess: (result) => {
      invalidateKeywordFieldBulkImport(queryClient, result.started);
      setOpen(false);
      toast.success(bulkImportSummary(result));
    },
  });
  const pending = start.isPending;
  const selected = importable.filter((app) => chosen.includes(app.appId));
  const allChosen =
    importable.length > 0 && selected.length === importable.length;
  const error = start.error
    ? apiErrorMessage(start.error, "Could not start the import")
    : null;

  function toggle(appId: string, checked: boolean) {
    setChosen((current) =>
      checked
        ? [...current, appId]
        : current.filter((entry) => entry !== appId),
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        if (next) {
          setChosen([]);
          start.reset();
        }
        setOpen(next);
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
              Every App Store app already imports its keyword fields.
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
                      next === true ? importable.map(({ appId }) => appId) : [],
                    )
                  }
                />
                <Label htmlFor={`${groupId}-all`}>
                  {`Select all (${importable.length})`}
                </Label>
              </div>
              <ul aria-label="App Store apps" className="flex flex-col">
                {importable.map((app) => (
                  <AppChoice
                    key={app.appId}
                    id={`${groupId}-${app.appId}`}
                    app={app}
                    checked={chosen.includes(app.appId)}
                    disabled={pending}
                    onChange={(checked) => toggle(app.appId, checked)}
                  />
                ))}
              </ul>
            </fieldset>
          )}
          {following.length > 0 ? (
            <p className="text-caption text-muted-foreground">
              {`Already importing: ${following
                .map((app) => app.name ?? app.appId)
                .join(", ")}`}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-dense text-destructive">
              {error}
            </p>
          ) : null}
        </DialogBody>

        <DialogFooter>
          <Button
            variant="outline"
            aria-disabled={pending || undefined}
            onClick={() => {
              if (!pending) setOpen(false);
            }}
          >
            Cancel
          </Button>
          <Button
            aria-disabled={pending || selected.length === 0 || undefined}
            onClick={() => {
              if (!pending && selected.length > 0) {
                start.mutate(selected.map(({ appId }) => appId));
              }
            }}
          >
            {pending ? <Loader2 className="animate-spin" /> : null}
            {pending ? "Importing…" : bulkImportSubmitLabel(selected.length)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
