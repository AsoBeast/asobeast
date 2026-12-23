"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { focusIsLost } from "@/lib/focus-handoff";
import { EMAIL_CONFIRMED_TITLE } from "@/lib/plan-choice";
import { AuthActions, AuthCard } from "./AuthCard";

export function takeLostFocus(title: HTMLHeadingElement | null) {
  if (title && focusIsLost()) title.focus();
}

export function EmailConfirmedCard() {
  return (
    <AuthCard
      title={EMAIL_CONFIRMED_TITLE}
      titleRef={takeLostFocus}
      description="Go back to the tab where you signed up and it continues by itself. To continue on this device, sign in."
    >
      <AuthActions>
        <Button asChild>
          <Link href="/login">
            <span>Sign in</span>
          </Link>
        </Button>
      </AuthActions>
    </AuthCard>
  );
}
