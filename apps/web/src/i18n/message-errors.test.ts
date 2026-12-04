import { IntlError, IntlErrorCode } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const reportBrowserError = vi.fn(async () => undefined);

vi.mock("@/lib/error-reporting", () => ({ reportBrowserError }));

async function reporter() {
  vi.resetModules();
  return (await import("./message-errors")).reportMessageError;
}

const missing = (key: string) =>
  new IntlError(IntlErrorCode.MISSING_MESSAGE, `No message for ${key}`);

describe("reportMessageError", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    reportBrowserError.mockClear();
    vi.restoreAllMocks();
  });

  it("reports a message the catalog cannot word", async () => {
    const report = await reporter();
    const error = missing("common.signOut");

    report(error);

    expect(reportBrowserError).toHaveBeenCalledExactlyOnceWith(error);
    expect(console.error).toHaveBeenCalledWith(error);
  });

  it("reports a message once, however often it renders", async () => {
    const report = await reporter();

    report(missing("common.signOut"));
    report(missing("common.signOut"));
    report(missing("common.plan"));

    expect(reportBrowserError).toHaveBeenCalledTimes(2);
  });
});
