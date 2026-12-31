"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { ApiError, requestPasswordReset } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFocusClaim } from "@/lib/focus-handoff";
import { useSingleFlight } from "@/lib/single-flight";
import { AuthActions, AuthCard, INLINE_LINK } from "./AuthCard";
import { AuthForm, type FieldReader } from "./AuthForm";
import { useAnswerFocus } from "./use-answer-focus";

const REFUSED_ADDRESS_STATUS = 400;
const LINK_SENT_FOCUS_KEY = "recovery-link-sent";

export function ForgotPasswordForm() {
  const [error, setError] = useState<string | null>(null);

  const {
    watchForm,
    hold: holdFocus,
    hand: handFocus,
  } = useAnswerFocus(LINK_SENT_FOCUS_KEY);
  const mutation = useMutation({
    mutationFn: (address: string) => requestPasswordReset(address),
    onSuccess: handFocus,
    onError: (err) => {
      setError(
        err instanceof ApiError
          ? err.envelope.message
          : "Could not send the recovery email. Try again shortly.",
      );
    },
  });
  const submitOnce = useSingleFlight(mutation);
  const claimFocus = useFocusClaim(LINK_SENT_FOCUS_KEY);
  const addressRefused =
    mutation.error instanceof ApiError &&
    mutation.error.envelope.statusCode === REFUSED_ADDRESS_STATUS;

  function submit(read: FieldReader) {
    setError(null);
    holdFocus();
    submitOnce(read("email"));
  }

  if (mutation.isSuccess) {
    return (
      <AuthCard
        title="Reset your password"
        description={`If ${mutation.variables} has an account, a recovery link is on its way. The link expires in an hour.`}
        announce
      >
        <AuthActions>
          <Button asChild variant="outline">
            <Link ref={claimFocus} href="/login">
              Back to sign in
            </Link>
          </Button>
        </AuthActions>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Reset your password"
      description="Enter your email and we will send you a recovery link."
      footer={
        <Link href="/login" className={INLINE_LINK}>
          Back to sign in
        </Link>
      }
    >
      <AuthForm
        ref={watchForm}
        onSend={submit}
        submitLabel="Email me a link"
        pending={mutation.isPending}
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            spellCheck={false}
            aria-invalid={addressRefused}
            aria-describedby={addressRefused ? "email-error" : undefined}
            required
          />
        </div>
        {error ? (
          <p
            id="email-error"
            role="alert"
            className="text-dense text-destructive"
          >
            {error}
          </p>
        ) : null}
      </AuthForm>
    </AuthCard>
  );
}
