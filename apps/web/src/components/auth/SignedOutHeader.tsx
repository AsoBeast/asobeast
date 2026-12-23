import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { PRODUCT_NAME } from "@/lib/brand";
import { MAIN_CONTENT_ID } from "@/lib/main-content";

export function SignedOutHeader({ children }: { children: ReactNode }) {
  return (
    <header className="page-gutter flex items-center justify-between gap-4 py-4 sm:[--gutter:1.5rem]">
      <Link
        href="/"
        className="flex shrink-0 items-center gap-2 rounded-md text-heading focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <Image
          src="/brand/mark.png"
          alt=""
          width={24}
          height={24}
          priority
          className="rounded-[6px]"
        />
        <span translate="no">{PRODUCT_NAME}</span>
      </Link>
      {children}
    </header>
  );
}

export function SignedOutPage({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <SignedOutHeader>
        <ThemeToggle />
      </SignedOutHeader>
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="page-gutter flex flex-1 items-center justify-center pt-6 pb-12 outline-none sm:pb-24 sm:[--gutter:1.5rem]"
      >
        {children}
      </main>
    </div>
  );
}
