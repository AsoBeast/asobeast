import type { ReactNode } from "react";
import { SignedOutHeader } from "@/components/auth/SignedOutHeader";
import { WallHeader } from "@/components/auth/WallHeader";
import { MAIN_CONTENT_ID } from "@/lib/main-content";
import { timePreferenceOf } from "@/lib/time-preference";
import { PreferredTimeProvider } from "@/lib/use-viewer-zone";
import { viewerWhenAnswered } from "@/lib/viewer";

export default async function WallLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const user = await viewerWhenAnswered();
  return (
    <PreferredTimeProvider preferred={timePreferenceOf(user)}>
      <div className="flex min-h-svh flex-col">
        <SignedOutHeader>
          <WallHeader />
        </SignedOutHeader>
        <main
          id={MAIN_CONTENT_ID}
          tabIndex={-1}
          className="page-gutter flex flex-1 flex-col py-6 outline-none sm:[--gutter:1.5rem]"
        >
          {children}
        </main>
      </div>
    </PreferredTimeProvider>
  );
}
