import { LOCALE_HEADER } from "@asobeast/shared";
import { afterEach, describe, expect, it, vi } from "vitest";

async function sentLocale(
  incoming: Record<string, string>,
): Promise<string | null> {
  vi.resetModules();
  vi.doMock("next/headers", () => ({
    headers: async () => new Headers(incoming),
  }));
  const fetchMock = vi.fn<typeof fetch>(async () => Response.json({}));
  vi.stubGlobal("fetch", fetchMock);
  const { apiFetch } = await import("./client");

  await apiFetch("/apps");

  return new Headers(fetchMock.mock.calls[0][1]?.headers).get(LOCALE_HEADER);
}

describe("the locale a server render asks the api for", () => {
  afterEach(() => {
    vi.doUnmock("next/headers");
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each(["en-XA", "en"])("is %s when the cookie chose it", async (chosen) => {
    expect(
      await sentLocale({
        cookie: `asobeast_session=abc; asobeast_locale=${chosen}`,
      }),
    ).toBe(chosen);
  });

  it.each([
    ["there is no locale cookie", { cookie: "asobeast_session=abc" }],
    ["there is no cookie", {}],
    [
      "the request carries a token",
      { cookie: "asobeast_locale=en-XA", authorization: "Bearer x" },
    ],
    [
      "only the browser header names one",
      { cookie: "asobeast_session=abc", [LOCALE_HEADER]: "en-XA" },
    ],
  ])("is absent when %s", async (_case, incoming) => {
    expect(await sentLocale(incoming)).toBeNull();
  });

  it("is absent in production while the locale is in development", async () => {
    vi.stubEnv("NODE_ENV", "production");

    expect(await sentLocale({ cookie: "asobeast_locale=en-XA" })).toBeNull();
  });

  it("is the development locale in a production build that speaks it", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PSEUDO_LOCALE", "true");

    expect(await sentLocale({ cookie: "asobeast_locale=en-XA" })).toBe("en-XA");
  });
});
