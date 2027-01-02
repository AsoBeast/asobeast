import { readRouteCacheEntry } from "next/dist/client/components/segment-cache/cache";
import { createCacheKey } from "next/dist/client/components/segment-cache/cache-key";

export function forgetSectionOfFirstRoute(): void {
  const key = createCacheKey(window.location.href, null);
  const route = readRouteCacheEntry(Date.now(), key);
  if (route?.canonicalUrl)
    route.canonicalUrl = route.canonicalUrl.replace(/#.*$/, "");
}
