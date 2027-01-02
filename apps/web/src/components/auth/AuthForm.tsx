"use client";

import type { FormEvent, ReactNode, Ref } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";
import { AuthPanel } from "./AuthCard";

export type FieldReader = (name: string) => string;

interface AuthFormProps {
  ref?: Ref<HTMLFormElement>;
  onSend: (read: FieldReader) => void;
  submitLabel: string;
  pending: boolean;
  locked?: boolean;
  footnote?: ReactNode;
  children: ReactNode;
}

export function AuthForm({
  ref,
  onSend,
  submitLabel,
  pending,
  locked = pending,
  footnote,
  children,
}: AuthFormProps) {
  const ready = useHydrated();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) return;
    const fields = new FormData(event.currentTarget);
    onSend((name) => String(fields.get(name) ?? ""));
  }

  return (
    <AuthPanel>
      <form
        method="post"
        ref={ref}
        onSubmit={submit}
        className="flex flex-col gap-4"
      >
        {children}
        <Button
          type="submit"
          size="lg"
          disabled={!ready}
          aria-disabled={locked || undefined}
        >
          {pending ? <Loader2 className="animate-spin" /> : null}
          {submitLabel}
        </Button>
        {footnote}
      </form>
    </AuthPanel>
  );
}
