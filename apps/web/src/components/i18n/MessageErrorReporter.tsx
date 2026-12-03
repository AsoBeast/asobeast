"use client";

import { NextIntlClientProvider, useLocale } from "next-intl";
import { reportMessageError } from "@/i18n/message-errors";

export function MessageErrorReporter({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <NextIntlClientProvider locale={useLocale()} onError={reportMessageError}>
      {children}
    </NextIntlClientProvider>
  );
}
