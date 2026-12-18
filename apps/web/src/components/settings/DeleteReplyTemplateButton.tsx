"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { ReviewReplyTemplate } from "@asobeast/shared";
import { ApiError, apiErrorMessage, deleteReplyTemplate } from "@/lib/api";
import { invalidateReplyTemplates } from "@/lib/queries";
import { DeleteChannelDialog } from "./alert-channel/DeleteChannelDialog";

const isGone = (error: unknown): boolean =>
  error instanceof ApiError && error.envelope.statusCode === 404;

export function DeleteReplyTemplateButton({
  template: { id, name },
}: {
  template: ReviewReplyTemplate;
}) {
  const queryClient = useQueryClient();
  const removing = useMutation({
    mutationFn: () => deleteReplyTemplate(id),
    onSuccess: () => toast.success("Template deleted"),
    onError: (error) =>
      toast.error(apiErrorMessage(error, "Could not delete the template")),
    onSettled: () => invalidateReplyTemplates(queryClient),
  });

  const remove = () =>
    removing.mutateAsync().catch((error: unknown) => {
      if (!isGone(error)) throw error;
    });

  return (
    <DeleteChannelDialog
      label={name}
      title={`Delete ${name}?`}
      description="Replies already written keep their text."
      cancelLabel="Keep it"
      pending={removing.isPending}
      onDelete={remove}
    />
  );
}
