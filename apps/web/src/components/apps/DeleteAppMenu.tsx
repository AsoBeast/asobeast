"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Folder, MoreVertical, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { assignAppFolder, deleteApp } from "@/lib/api";
import {
  appFoldersOptions,
  appKeys,
  invalidateAppFolderAssignment,
  portfolioKey,
  removeAppQueries,
} from "@/lib/queries";
import { siblingControl, useCloseFocusHandoff } from "@/lib/focus-handoff";
import { useSingleFlight } from "@/lib/single-flight";

const APP_ROW = "tr, li";
const ROW_LINK = "a[href]";
const SECTION_CONTROL = '[role="tab"][aria-selected="true"]';

function deleteSuccessor(trigger: HTMLElement | null): HTMLElement | null {
  const row = trigger?.closest(APP_ROW) ?? null;
  return (
    siblingControl(row, ROW_LINK) ??
    row?.closest("section")?.querySelector<HTMLElement>(SECTION_CONTROL) ??
    null
  );
}

export function DeleteAppMenu({
  id,
  name,
  folderId,
}: {
  id: string;
  name: string;
  folderId?: string | null;
}) {
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { handOff, onCloseAutoFocus } = useCloseFocusHandoff();
  const { data: folders = [] } = useQuery(appFoldersOptions);

  const assignMutation = useMutation({
    mutationFn: (targetFolderId: string | null) =>
      assignAppFolder(id, targetFolderId),
    onSuccess: () => {
      invalidateAppFolderAssignment(queryClient, id);
      toast.success("Folder updated");
    },
    onError: () => {
      toast.error("Could not update folder");
    },
  });

  const mutation = useMutation({
    mutationFn: () => deleteApp(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: appKeys.all });
      void queryClient.invalidateQueries({ queryKey: portfolioKey });
      removeAppQueries(queryClient, id);
      handOff(deleteSuccessor(trigger.current));
      setConfirmOpen(false);
      toast.success(`Deleted ${name}`);
    },
    onError: () => {
      toast.error(`Could not delete ${name}`);
    },
  });
  const deleteOnce = useSingleFlight(mutation);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          asChild
          onClick={(event) => event.stopPropagation()}
        >
          <Button
            ref={trigger}
            variant="ghost"
            size="icon-sm"
            aria-label={`App actions, ${name}`}
          >
            <MoreVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {folders.length > 0 ? (
            <>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <Folder />
                  <span>Folder</span>
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuRadioGroup
                    value={folderId ?? "none"}
                    onValueChange={(val) => {
                      if (assignMutation.isPending) return;
                      assignMutation.mutate(val === "none" ? null : val);
                    }}
                  >
                    <DropdownMenuRadioItem value="none">
                      <span>No folder</span>
                    </DropdownMenuRadioItem>
                    {folders.map((f) => (
                      <DropdownMenuRadioItem key={f.id} value={f.id}>
                        <span>{f.name}</span>
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuSeparator />
            </>
          ) : null}
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => setConfirmOpen(true)}
          >
            <Trash2 />
            <span>Delete app</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent onCloseAutoFocus={onCloseAutoFocus}>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the app and all of its snapshots, tracked
              keywords and ranking history. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={mutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={mutation.isPending}
              onClick={(event) => {
                event.preventDefault();
                deleteOnce();
              }}
            >
              {mutation.isPending ? "Deleting…" : "Delete app"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
