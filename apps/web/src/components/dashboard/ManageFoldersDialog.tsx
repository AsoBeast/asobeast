"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Folder, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createAppFolder, deleteAppFolder, updateAppFolder } from "@/lib/api";
import {
  appFoldersOptions,
  invalidateAppFolderAssignment,
  invalidateAppFoldersMutation,
} from "@/lib/queries";

export function ManageFoldersDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { data: folders = [] } = useQuery(appFoldersOptions);
  const [newFolderName, setNewFolderName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  const createMutation = useMutation({
    mutationFn: (name: string) => createAppFolder({ name }),
    onSuccess: () => {
      invalidateAppFoldersMutation(queryClient);
      setNewFolderName("");
      toast.success("Folder created");
    },
    onError: () => {
      toast.error("Could not create folder. Name may already exist.");
    },
  });

  const renameMutation = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      updateAppFolder(id, { name }),
    onSuccess: () => {
      invalidateAppFoldersMutation(queryClient);
      setEditingId(null);
      setEditingName("");
      toast.success("Folder renamed");
    },
    onError: () => {
      toast.error("Could not rename folder. Name may already exist.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAppFolder(id),
    onSuccess: () => {
      invalidateAppFolderAssignment(queryClient);
      toast.success("Folder deleted");
    },
    onError: () => {
      toast.error("Could not delete folder");
    },
  });

  function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    createMutation.mutate(trimmed);
  }

  function startRename(id: string, currentName: string) {
    setEditingId(id);
    setEditingName(currentName);
  }

  function handleRename(id: string) {
    const trimmed = editingName.trim();
    if (!trimmed) return;
    renameMutation.mutate({ id, name: trimmed });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Manage folders</DialogTitle>
          <DialogDescription>
            Organize apps into categories. Linked apps across stores share the
            same folder.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleCreate} className="flex items-center gap-2 pt-2">
          <Input
            placeholder="New folder name"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            disabled={createMutation.isPending}
            className="flex-1"
          />
          <Button
            type="submit"
            size="sm"
            disabled={!newFolderName.trim() || createMutation.isPending}
          >
            <Plus />
            <span>Add</span>
          </Button>
        </form>

        <div className="mt-4 flex max-h-[280px] flex-col gap-1 overflow-y-auto pr-1">
          {folders.length === 0 ? (
            <p className="py-6 text-center text-dense text-muted-foreground">
              No folders yet. Create your first folder above.
            </p>
          ) : (
            folders.map((folder) => (
              <div
                key={folder.id}
                className="flex items-center justify-between gap-2 rounded-md p-2 hover:bg-muted/50"
              >
                {editingId === folder.id ? (
                  <div className="flex flex-1 items-center gap-2">
                    <Input
                      size-variant="sm"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      aria-label="Folder name"
                      autoFocus
                      className="h-8 flex-1"
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleRename(folder.id);
                        } else if (e.key === "Escape") {
                          setEditingId(null);
                        }
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Save name"
                      onClick={() => handleRename(folder.id)}
                      disabled={renameMutation.isPending || !editingName.trim()}
                    >
                      <Check className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Cancel editing"
                      onClick={() => setEditingId(null)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="flex min-w-0 items-center gap-2">
                      <Folder className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="truncate text-dense font-medium">
                        {folder.name}
                      </span>
                      <span className="numeric text-caption text-muted-foreground">
                        {folder.appCount === 1
                          ? "1 app"
                          : `${folder.appCount} apps`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Rename folder ${folder.name}`}
                        onClick={() => startRename(folder.id, folder.name)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete folder ${folder.name}`}
                        onClick={() => deleteMutation.mutate(folder.id)}
                        disabled={deleteMutation.isPending}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </div>
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
