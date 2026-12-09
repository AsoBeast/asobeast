import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@asobeast/shared";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import { Toaster } from "@/components/ui/sonner";
import { Providers } from "./providers";
import "@fontsource-variable/geist/wght.css";
import "./globals.css";
import { CheckoutReturn } from "@/components/billing/CheckoutReturn";
import { ViewerZoneCookie } from "@/components/layout/ViewerZoneCookie";
import { MessageErrorReporter } from "@/components/i18n/MessageErrorReporter";
import { STREAMING_SEGMENT_GUARD } from "@/lib/streaming-segment-guard";
import { PRODUCT_NAME } from "@/lib/brand";
import { MAIN_CONTENT_ID } from "@/lib/main-content";
import { NO_TIME_PREFERENCE, timePreferenceOf } from "@/lib/time-preference";
import { StoredTimeProvider, ViewerZoneProvider } from "@/lib/use-viewer-zone";
import { viewerWhenAnswered } from "@/lib/viewer";
import {
  trustedClock,
  trustedZone,
  VIEWER_CLOCK_COOKIE,
  VIEWER_ZONE_COOKIE,
} from "@/lib/viewer-zone";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  ),
  applicationName: PRODUCT_NAME,
  title: {
    default: PRODUCT_NAME,
    template: `%s · ${PRODUCT_NAME}`,
  },
  description: "Open-source App Store Optimization toolkit",
  appleWebApp: {
    capable: true,
    title: PRODUCT_NAME,
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf9f7" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0b0a" },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  const { common } = await getMessages();
  const cookieStore = await cookies();
  const zone = trustedZone(cookieStore.get(VIEWER_ZONE_COOKIE)?.value);
  const clock = trustedClock(cookieStore.get(VIEWER_CLOCK_COOKIE)?.value);
  const preferred = cookieStore.has(SESSION_COOKIE)
    ? timePreferenceOf(await viewerWhenAnswered())
    : NO_TIME_PREFERENCE;

  return (
    <html lang={locale} suppressHydrationWarning className="h-full antialiased">
      <head>
        <script dangerouslySetInnerHTML={{ __html: STREAMING_SEGMENT_GUARD }} />
      </head>
      <body className="min-h-full font-sans">
        <a
          href={`#${MAIN_CONTENT_ID}`}
          className="sr-only rounded-md bg-background px-4 py-2 text-dense font-medium focus-visible:not-sr-only focus-visible:absolute focus-visible:top-4 focus-visible:left-4 focus-visible:z-50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none print:hidden"
        >
          Skip to content
        </a>
        <NextIntlClientProvider messages={{ common }}>
          <MessageErrorReporter>
            <ViewerZoneProvider zone={zone} clock={clock} preferred={preferred}>
              <Providers>
                <StoredTimeProvider>
                  <CheckoutReturn />
                  <ViewerZoneCookie />
                  {children}
                  <Toaster />
                </StoredTimeProvider>
              </Providers>
            </ViewerZoneProvider>
          </MessageErrorReporter>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
