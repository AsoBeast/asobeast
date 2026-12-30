"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { isUnauthorized, logout } from "@/lib/api";
import { invalidateAuth } from "@/lib/queries";

export function useSignOut() {
  const queryClient = useQueryClient();
  const leave = () => {
    invalidateAuth(queryClient);
    window.location.replace("/login");
  };
  return useMutation({
    mutationFn: () => logout(),
    onSuccess: leave,
    onError: (error) => {
      if (isUnauthorized(error)) leave();
      else toast.error("Could not sign out.");
    },
  });
}
