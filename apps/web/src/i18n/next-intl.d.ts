import type { Locale } from "@asobeast/shared";
import type { WebMessages } from "./english";

declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: WebMessages;
  }
}
