"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type {
  ActionItem,
  ActionListResult,
  ActionStatus,
  ActionUpdateRequest,
} from "@asobeast/shared";
import { ApiError, updateAction } from "@/lib/api";
import { armFocusHandoff } from "@/lib/focus-handoff";
import { actionKeys, invalidateActionMutation } from "@/lib/queries";
import { useSingleFlight } from "@/lib/single-flight";
import { applyToList, listedStatuses } from "./optimistic-lists";
import { queueFocusMove } from "./queue-filters";
import { focusAfterRemoval, rowControlKey } from "./row-focus";

function undoRequest(before: ActionItem): ActionUpdateRequest {
  if (before.status === "SNOOZED" && before.snoozedUntil) {
    return {
      status: "SNOOZED",
      snoozedUntil: before.snoozedUntil,
      revert: true,
    };
  }
  return { status: "OPEN", revert: true };
}

export function useActionUpdate(
  item: ActionItem,
  { queueStatuses }: { queueStatuses?: readonly ActionStatus[] } = {},
) {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: (body: ActionUpdateRequest) => updateAction(item.id, body),
    onMutate: async (body) => {
      await queryClient.cancelQueries({ queryKey: actionKeys.all });
      const previous = queryClient.getQueriesData<ActionListResult>({
        queryKey: actionKeys.lists,
      });
      const move = queueStatuses
        ? queueFocusMove(item.status, body.status, queueStatuses)
        : null;
      if (move === "neighbour") focusAfterRemoval(item.id);
      if (move === "control") armFocusHandoff(rowControlKey(item.id));
      for (const [key, list] of previous) {
        if (!list) continue;
        queryClient.setQueryData(
          key,
          applyToList(list, listedStatuses(key), new Set([item.id]), body),
        );
      }
      return { previous, before: item, move };
    },
    onError: (error, _body, context) => {
      if (context?.move) armFocusHandoff(rowControlKey(item.id));
      for (const [key, data] of context?.previous ?? []) {
        queryClient.setQueryData(key, data);
      }
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Could not update the action",
      );
    },
    onSuccess: (_updated, body, context) => {
      if (body.revert) return;
      if (body.status === "OPEN") {
        toast.success("Action reopened");
        return;
      }
      if (body.status === "SNOOZED") return;
      toast.success(body.status === "DONE" ? "Marked done" : "Dismissed", {
        action: {
          label: "Undo",
          onClick: () => update(undoRequest(context.before)),
        },
      });
    },
    onSettled: () => invalidateActionMutation(queryClient, item.scope.appId),
  });

  const update = useSingleFlight(mutation);

  return { update, isPending: mutation.isPending };
}
