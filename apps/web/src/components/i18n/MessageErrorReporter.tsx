"use client";

import { NextIntlClientProvider, useLocale } from "next-intl";
import { reportMessageError } from "@/i18n/message-errors";

export function MessageErrorReporter({
  children,
}: {
  children: React.ReactNode;
}) {
  const locale = useLocale();

  return (
    <NextIntlClientProvider locale={locale} onError={reportMessageError}>
      {children}
    </NextIntlClientProvider>
  );
}
