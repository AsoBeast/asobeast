import type { Locale } from "@asobeast/shared";
import type common from "../../messages/en/common.json";

declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: { common: typeof common };
  }
}
