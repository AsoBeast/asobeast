"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { InlineQueryError } from "@/components/layout/InlineQueryError";
import { Button } from "@/components/ui/button";
import { ApiError, resendVerification, verifyEmail } from "@/lib/api";
import { entryDestination } from "@/lib/auth-routes";
import { authMeOptions } from "@/lib/queries";
import { resendRefusal } from "@/lib/resend-refusal";
import { useSingleFlight } from "@/lib/single-flight";
import { AuthActions, AuthAside, AuthCard } from "./AuthCard";
import { EmailConfirmedCard } from "./EmailConfirmedCard";
import { useAuth } from "./use-auth";
import { useSessionEntry } from "./use-session-entry";

function NewLinkButton() {
  const resend = useMutation({ mutationFn: resendVerification });
  const resendOnce = useSingleFlight(resend);
  const locked = resend.isPending || resend.isSuccess;

  return (
    <>
      <Button
        variant="outline"
        aria-disabled={locked || undefined}
        onClick={() => {
          if (!locked) resendOnce();
        }}
      >
        {resend.isPending ? <Loader2 className="animate-spin" /> : null}
        {resend.isSuccess ? "New link sent" : "Send me a new link"}
      </Button>
      {resend.isError ? (
        <p className="text-dense text-destructive">
          {resendRefusal(resend.error)}
        </p>
      ) : null}
    </>
  );
}

const isSignedOut = (error: Error): boolean =>
  error instanceof ApiError && error.envelope.statusCode === 401;

function AfterRefusal() {
  const { authenticated, isLoading } = useAuth();
  const viewer = useQuery({
    ...authMeOptions,
    enabled: authenticated,
    staleTime: 0,
  });

  if (isLoading || (authenticated && !viewer.isFetchedAfterMount)) return null;
  if (viewer.isError && !isSignedOut(viewer.error)) {
    return (
      <InlineQueryError message="Could not check your account." read={viewer} />
    );
  }
  if (!viewer.data?.emailVerified) return <NewLinkButton />;
  return (
    <>
      <p className="text-dense">Your email is already confirmed.</p>
      <Button asChild variant="outline">
        <Link href={entryDestination(viewer.data, null)}>Continue</Link>
      </Button>
    </>
  );
}

export function VerifyEmailContent() {
  const token = useSearchParams().get("token") ?? "";

  const { mutation, sessionDropped } = useSessionEntry({
    establish: () => verifyEmail(token),
    destination: (user) => entryDestination(user, null),
    keptWhenUnanswered: false,
  });
  const confirmOnce = useSingleFlight(mutation);
  const confirmLocked = mutation.isPending || mutation.isSuccess;

  if (token === "") {
    return (
      <AuthCard
        title="Confirmation link incomplete"
        description="Open the link from your confirmation email."
      >
        <AuthActions>
          <Button asChild variant="outline">
            <Link href="/login">Back to sign in</Link>
          </Button>
        </AuthActions>
      </AuthCard>
    );
  }

  if (sessionDropped) return <EmailConfirmedCard />;

  const reason =
    mutation.error instanceof ApiError
      ? mutation.error.envelope.message
      : "That confirmation link is no longer valid.";

  return (
    <AuthCard
      title="Confirm your email"
      description="Confirm that this address is yours and that you created this account."
    >
      <AuthActions>
        <Button
          aria-disabled={confirmLocked || undefined}
          onClick={() => {
            if (!confirmLocked) confirmOnce();
          }}
        >
          {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
          Confirm my email
        </Button>
        {mutation.isError ? (
          <>
            <p className="text-dense text-destructive">{reason}</p>
            <AfterRefusal />
          </>
        ) : null}
      </AuthActions>
      <AuthAside>
        <p className="text-caption">
          Signed in as someone else? Sign out first, then open this link again.
        </p>
      </AuthAside>
    </AuthCard>
  );
}
