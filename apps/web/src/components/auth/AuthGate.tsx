"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { entryDestination, isPublicRoute } from "@/lib/auth-routes";
import { returnedFromBilling } from "@/lib/checkout-return";
import { AccountNotice } from "./AccountNotice";
import { SessionCheck } from "./SessionCheck";
import { useLeaveFor } from "./use-leave-for";
import { useSignedOutRedirect } from "./use-signed-out-redirect";
import { MAIN_CONTENT_ID } from "@/lib/main-content";

export function AuthGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isPublic = isPublicRoute(pathname);
  const signedOut = useSignedOutRedirect(!isPublic);
  const { leaving } = useLeaveFor((user) =>
    user.entryStep && !returnedFromBilling(window.location.search)
      ? entryDestination(user, null)
      : null,
  );

  if (signedOut || leaving) {
    return (
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="flex flex-1 items-center justify-center px-4 py-6 sm:px-6"
      >
        <SessionCheck />
      </main>
    );
  }

  return (
    <>
      {isPublic ? null : <AccountNotice />}
      {children}
    </>
  );
}
