import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import {
  DEVELOPMENT_LOCALES,
  LOCALE_COOKIE,
  pseudoMessages,
} from "@asobeast/shared";
import common from "../../messages/en/common.json";
import { interfaceLocale } from "./interface-locale";

const ENGLISH = { common };

export default getRequestConfig(async () => {
  const locale = interfaceLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return {
    locale,
    messages: DEVELOPMENT_LOCALES.includes(locale)
      ? pseudoMessages(ENGLISH)
      : ENGLISH,
    timeZone: "UTC",
  };
});
