"use client";

import { Button } from "@/components/ui/button";
import {
  CONTINUE_HERE,
  EMAIL_CONFIRMED_TITLE,
  PAYMENT_OPEN_ELSEWHERE,
} from "@/lib/plan-choice";
import { AuthActions, AuthCard } from "./AuthCard";
import { takeLostFocus } from "./EmailConfirmedCard";

export function PaymentElsewhereCard({ destination }: { destination: string }) {
  return (
    <AuthCard
      title={EMAIL_CONFIRMED_TITLE}
      titleRef={takeLostFocus}
      width="wall"
      description={PAYMENT_OPEN_ELSEWHERE}
    >
      <AuthActions>
        <Button onClick={() => window.location.replace(destination)}>
          {CONTINUE_HERE}
        </Button>
      </AuthActions>
    </AuthCard>
  );
}
