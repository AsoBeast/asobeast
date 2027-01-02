import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import { Toaster } from "@/components/ui/sonner";
import { Providers } from "./providers";
import "@fontsource-variable/geist/wght.css";
import "./globals.css";
import { CheckoutReturn } from "@/components/billing/CheckoutReturn";
import { SectionArrival } from "@/components/layout/SectionArrival";
import { ViewerZoneCookie } from "@/components/layout/ViewerZoneCookie";
import { MessageErrorReporter } from "@/components/i18n/MessageErrorReporter";
import { EARLY_SCROLL_RECORD } from "@/lib/early-scroll";
import { EARLY_TEXT_RECORD } from "@/lib/early-text";
import { STREAMING_SEGMENT_GUARD } from "@/lib/streaming-segment-guard";
import { PRODUCT_NAME } from "@/lib/brand";
import { MAIN_CONTENT_ID } from "@/lib/main-content";
import { StoredTimeProvider, ViewerZoneProvider } from "@/lib/use-viewer-zone";
import {
  cookieZone,
  trustedClock,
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
  const zone = cookieZone(cookieStore.get(VIEWER_ZONE_COOKIE)?.value);
  const clock = trustedClock(cookieStore.get(VIEWER_CLOCK_COOKIE)?.value);

  return (
    <html lang={locale} suppressHydrationWarning className="h-full antialiased">
      <head>
        <script dangerouslySetInnerHTML={{ __html: STREAMING_SEGMENT_GUARD }} />
        <script dangerouslySetInnerHTML={{ __html: EARLY_SCROLL_RECORD }} />
        <script dangerouslySetInnerHTML={{ __html: EARLY_TEXT_RECORD }} />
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
            <ViewerZoneProvider
              zone={zone ?? "UTC"}
              zoneKnown={zone !== null}
              clock={clock}
            >
              <Providers>
                <StoredTimeProvider>
                  <CheckoutReturn />
                  <ViewerZoneCookie />
                  <SectionArrival />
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
