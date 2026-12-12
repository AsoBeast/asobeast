"use client";

import { useRef, useState, type RefObject } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AppFolder } from "@asobeast/shared";
import { Check, Folder, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import {
  failedRead,
  InlineQueryError,
} from "@/components/layout/InlineQueryError";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  apiErrorMessage,
  createAppFolder,
  deleteAppFolder,
  updateAppFolder,
} from "@/lib/api";
import {
  armFocusHandoff,
  returnFocusTo,
  survivingNeighbour,
  useFocusAfterCommit,
  useFocusClaim,
} from "@/lib/focus-handoff";
import {
  appFoldersOptions,
  invalidateAppFolderAssignment,
  invalidateAppFoldersMutation,
} from "@/lib/queries";

function FolderRow({
  folder,
  isEditing,
  editingName,
  onEditingNameChange,
  onStartRename,
  onSaveRename,
  onCancelRename,
  onDelete,
  isRenaming,
  isDeleting,
  registerRenameButton,
  registerDeleteButton,
}: {
  folder: AppFolder;
  isEditing: boolean;
  editingName: string;
  onEditingNameChange: (name: string) => void;
  onStartRename: () => void;
  onSaveRename: () => void;
  onCancelRename: () => void;
  onDelete: () => void;
  isRenaming: boolean;
  isDeleting: boolean;
  registerRenameButton: (node: HTMLButtonElement | null) => void;
  registerDeleteButton: (node: HTMLButtonElement | null) => void;
}) {
  const claimRenameFocus = useFocusClaim(`folder-rename:${folder.id}`);

  if (isEditing) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md p-2 hover:bg-muted/50">
        <div className="flex flex-1 items-center gap-2">
          <Input
            value={editingName}
            maxLength={100}
            onChange={(e) => onEditingNameChange(e.target.value)}
            aria-label="Folder name"
            readOnly={isRenaming}
            aria-disabled={isRenaming || undefined}
            autoFocus
            className="h-8 flex-1"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onSaveRename();
              }
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Save name"
            aria-disabled={isRenaming || !editingName.trim() || undefined}
            onClick={onSaveRename}
          >
            <Check className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Cancel editing"
            onClick={onCancelRename}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-2 rounded-md p-2 hover:bg-muted/50">
      <div className="flex min-w-0 items-center gap-2">
        <Folder className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="truncate text-dense font-medium">{folder.name}</span>
        <span className="numeric text-caption text-muted-foreground">
          {folder.appCount === 1 ? "1 app" : `${folder.appCount} apps`}
        </span>
      </div>
      <div className="flex items-center gap-1">
        <Button
          ref={(node) => {
            registerRenameButton(node);
            claimRenameFocus(node);
          }}
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Rename folder ${folder.name}`}
          onClick={onStartRename}
        >
          <Pencil className="h-3.5 w-3.5" />
        </Button>
        <Button
          ref={registerDeleteButton}
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Delete folder ${folder.name}`}
          aria-disabled={isDeleting || undefined}
          onClick={onDelete}
        >
          <Trash2 className="h-3.5 w-3.5 text-destructive" />
        </Button>
      </div>
    </div>
  );
}

export function ManageFoldersDialog({
  open,
  onOpenChange,
  returnFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus?: RefObject<HTMLElement | null>;
}) {
  const queryClient = useQueryClient();
  const foldersRead = useQuery(appFoldersOptions);
  const folders = foldersRead.data ?? [];
  const [newFolderName, setNewFolderName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const editSessionRef = useRef(0);
  const createInputRef = useRef<HTMLInputElement | null>(null);
  const renameButtonsRef = useRef(new Map<string, HTMLButtonElement>());
  const deleteButtonsRef = useRef(new Map<string, HTMLButtonElement>());
  const focusAfterCommit = useFocusAfterCommit();

  const createMutation = useMutation({
    mutationFn: (name: string) => createAppFolder({ name }),
    onSuccess: () => {
      invalidateAppFoldersMutation(queryClient);
      setNewFolderName("");
      toast.success("Folder created");
    },
    onError: (err) => {
      toast.error(apiErrorMessage(err, "Could not create folder"));
    },
  });

  const renameMutation = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string; session: number }) =>
      updateAppFolder(id, { name }),
    onSuccess: (_data, variables) => {
      invalidateAppFoldersMutation(queryClient);
      if (variables.session === editSessionRef.current) {
        armFocusHandoff(`folder-rename:${variables.id}`);
        setEditingId(null);
        setEditingName("");
      }
      toast.success("Folder renamed");
    },
    onError: (err) => {
      toast.error(apiErrorMessage(err, "Could not rename folder"));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAppFolder(id),
    onSuccess: (_data, deletedId) => {
      const nextFolder = survivingNeighbour(
        folders,
        (folder) => folder.id === deletedId,
      );
      const target = nextFolder
        ? (renameButtonsRef.current.get(nextFolder.id) ??
          createInputRef.current)
        : createInputRef.current;
      const leaving = deleteButtonsRef.current.get(deletedId) ?? null;
      focusAfterCommit(target, leaving);
      invalidateAppFolderAssignment(queryClient);
      toast.success("Folder deleted");
    },
    onError: (err) => {
      toast.error(apiErrorMessage(err, "Could not delete folder"));
    },
  });

  function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (createMutation.isPending) return;
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    createMutation.mutate(trimmed);
  }

  function startRename(id: string, currentName: string) {
    editSessionRef.current += 1;
    setEditingId(id);
    setEditingName(currentName);
  }

  function cancelRename(id: string) {
    editSessionRef.current += 1;
    armFocusHandoff(`folder-rename:${id}`);
    setEditingId(null);
    setEditingName("");
  }

  function handleRename(id: string) {
    if (renameMutation.isPending) return;
    const trimmed = editingName.trim();
    if (!trimmed) return;
    renameMutation.mutate({
      id,
      name: trimmed,
      session: editSessionRef.current,
    });
  }

  function handleDelete(id: string) {
    if (deleteMutation.isPending) return;
    deleteMutation.mutate(id);
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      editSessionRef.current += 1;
      setEditingId(null);
      setEditingName("");
    }
    onOpenChange(nextOpen);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="sm:max-w-[425px]"
        onCloseAutoFocus={returnFocusTo(returnFocus)}
        onEscapeKeyDown={(event) => {
          if (editingId === null) return;
          event.preventDefault();
          cancelRename(editingId);
        }}
      >
        <DialogHeader>
          <DialogTitle>Manage folders</DialogTitle>
          <DialogDescription>
            Organize apps into categories. Linked apps across stores share the
            same folder.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleCreate} className="flex items-center gap-2 pt-2">
          <Input
            ref={createInputRef}
            aria-label="New folder name"
            placeholder="New folder name"
            value={newFolderName}
            maxLength={100}
            onChange={(e) => setNewFolderName(e.target.value)}
            readOnly={createMutation.isPending}
            aria-disabled={createMutation.isPending || undefined}
            className="flex-1"
          />
          <Button
            type="submit"
            size="sm"
            aria-disabled={
              !newFolderName.trim() || createMutation.isPending || undefined
            }
          >
            <Plus />
            <span>Add</span>
          </Button>
        </form>

        <div className="mt-4 flex max-h-[280px] flex-col gap-1 overflow-y-auto pr-1">
          {failedRead(foldersRead) ? (
            <div className="py-4">
              <InlineQueryError
                message="Could not load folders."
                read={foldersRead}
              />
            </div>
          ) : foldersRead.isPending ? (
            <p className="py-6 text-center text-dense text-muted-foreground">
              Loading folders…
            </p>
          ) : folders.length === 0 ? (
            <p className="py-6 text-center text-dense text-muted-foreground">
              No folders yet. Create your first folder above.
            </p>
          ) : (
            folders.map((folder) => (
              <FolderRow
                key={folder.id}
                folder={folder}
                isEditing={editingId === folder.id}
                editingName={editingName}
                onEditingNameChange={setEditingName}
                onStartRename={() => startRename(folder.id, folder.name)}
                onSaveRename={() => handleRename(folder.id)}
                onCancelRename={() => cancelRename(folder.id)}
                onDelete={() => handleDelete(folder.id)}
                isRenaming={renameMutation.isPending}
                isDeleting={deleteMutation.isPending}
                registerRenameButton={(node) => {
                  if (node) {
                    renameButtonsRef.current.set(folder.id, node);
                  } else {
                    renameButtonsRef.current.delete(folder.id);
                  }
                }}
                registerDeleteButton={(node) => {
                  if (node) {
                    deleteButtonsRef.current.set(folder.id, node);
                  } else {
                    deleteButtonsRef.current.delete(folder.id);
                  }
                }}
              />
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
