import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { LOCALE_COOKIE } from "@asobeast/shared";
import { interfaceLocale } from "./interface-locale";
import { reportMessageError } from "./message-errors";
import { messagesOf } from "./messages";

export default getRequestConfig(async () => {
  const locale = interfaceLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return {
    locale,
    messages: await messagesOf(locale),
    timeZone: "UTC",
    onError: reportMessageError,
  };
});
