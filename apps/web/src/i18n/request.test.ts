import { LOCALE_COOKIE } from "@asobeast/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cookieJar = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = cookieJar.get(name);
      return value === undefined ? undefined : { name, value };
    },
  }),
}));

vi.mock("next-intl/server", () => ({
  getRequestConfig: (config: unknown) => config,
}));

async function requestConfig(
  nodeEnv: string,
  cookie?: string,
  pseudoLocale?: string,
) {
  vi.stubEnv("NODE_ENV", nodeEnv);
  if (pseudoLocale !== undefined) vi.stubEnv("PSEUDO_LOCALE", pseudoLocale);
  if (cookie !== undefined) cookieJar.set(LOCALE_COOKIE, cookie);
  const { default: config } = await import("./request");
  return config({ requestLocale: Promise.resolve(undefined) });
}

const ENGLISH = {
  locale: "en",
  messages: { common: { signOut: "Sign out" } },
  timeZone: "UTC",
};

describe("the request locale", () => {
  beforeEach(() => cookieJar.clear());
  afterEach(() => vi.unstubAllEnvs());

  it("speaks the pseudo locale in development", async () => {
    expect(await requestConfig("development", "en-XA")).toMatchObject({
      locale: "en-XA",
      messages: { common: { signOut: "[Šíğñ óûţ one]" } },
      timeZone: "UTC",
    });
  });

  it("refuses the pseudo locale in production", async () => {
    expect(await requestConfig("production", "en-XA")).toMatchObject(ENGLISH);
  });

  it("speaks the pseudo locale in a production build told to", async () => {
    expect(await requestConfig("production", "en-XA", "true")).toMatchObject({
      locale: "en-XA",
    });
  });

  it("refuses the pseudo locale in development told not to speak it", async () => {
    expect(await requestConfig("development", "en-XA", "false")).toMatchObject(
      ENGLISH,
    );
  });

  it.each(["xx", "", "en"])(
    "speaks english for the cookie %j",
    async (value) => {
      expect(await requestConfig("development", value)).toMatchObject(ENGLISH);
    },
  );

  it("speaks english without a cookie", async () => {
    expect(await requestConfig("development")).toMatchObject(ENGLISH);
  });

  it("reports a message a server component cannot word", async () => {
    const { reportMessageError } = await import("./message-errors");

    expect(await requestConfig("production")).toMatchObject({
      onError: reportMessageError,
    });
  });
});
