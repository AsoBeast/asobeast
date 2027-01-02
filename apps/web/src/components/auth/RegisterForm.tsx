"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueryState } from "nuqs";
import { register } from "@/lib/api";
import { entryDestination } from "@/lib/auth-routes";
import { planParam } from "@/lib/search-params";
import { PASSWORD_HINT, passwordError } from "@/lib/password";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  authFieldError,
  fieldErrorProps,
  type AuthFieldError,
} from "./field-error";
import { AuthCard, INLINE_LINK } from "./AuthCard";
import { AuthForm, type FieldReader } from "./AuthForm";
import { FieldErrorMessage } from "./FieldErrorMessage";
import { LegalConsent } from "./LegalConsent";
import { PasswordField } from "./PasswordField";
import { SessionNotKeptAlert } from "./SessionNotKeptAlert";
import { useSessionEntry } from "./use-session-entry";
import { useSingleFlight } from "@/lib/single-flight";

export function RegisterForm({ billing }: { billing: boolean }) {
  const [error, setError] = useState<AuthFieldError | null>(null);
  const [plan] = useQueryState("plan", planParam);

  const { mutation, sessionDropped } = useSessionEntry({
    establish: register,
    destination: (user) => entryDestination(user, plan),
    onFailure: (err) =>
      setError(authFieldError(err, "Could not create the account. Try again.")),
  });
  const submitOnce = useSingleFlight(mutation);
  const locked = mutation.isPending || mutation.isSuccess || sessionDropped;

  function submit(read: FieldReader) {
    setError(null);
    const password = read("password");
    const problem = passwordError(password);
    if (problem) {
      setError({ field: "password", message: problem });
      return;
    }
    submitOnce({
      email: read("email"),
      password,
      name: read("name").trim() || undefined,
    });
  }

  return (
    <AuthCard
      title="Create account"
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className={INLINE_LINK}>
            Sign in
          </Link>
        </>
      }
    >
      {sessionDropped ? (
        <SessionNotKeptAlert outcome="Your account was created." offerSignIn />
      ) : null}
      <AuthForm
        onSend={submit}
        submitLabel="Create account"
        pending={mutation.isPending}
        locked={locked}
        footnote={billing ? <LegalConsent /> : null}
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor="name">Name (optional)</Label>
          <Input id="name" name="name" autoComplete="name" />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            spellCheck={false}
            {...fieldErrorProps(error, "email", "email-error")}
            required
          />
          <FieldErrorMessage error={error} field="email" id="email-error" />
        </div>
        <PasswordField
          label="Password"
          autoComplete="new-password"
          hint={PASSWORD_HINT}
          error={error?.field === "password" ? error.message : null}
        />
        <FieldErrorMessage error={error} field="form" id="form-error" />
      </AuthForm>
    </AuthCard>
  );
}
