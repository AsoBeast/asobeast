import { afterEach, expect, it, vi } from "vitest";
import AppReportPage from "./page";

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ toString: () => "", getAll: () => [] }),
}));

const answer = (json: unknown) => new Response(JSON.stringify(json));

afterEach(() => {
  vi.unstubAllGlobals();
});

it("reads the figures only after the status that hides a note", async () => {
  const status = Promise.withResolvers<Response>();
  const asked: string[] = [];
  vi.stubGlobal("fetch", (url: string) => {
    const path = new URL(url, "http://api.test").pathname;
    asked.push(path);
    if (path.endsWith("/first-run")) return status.promise;
    return Promise.resolve(answer({ id: "app-1", country: "us" }));
  });

  const page = AppReportPage({ params: Promise.resolve({ id: "app-1" }) });
  await vi.waitFor(() => expect(asked).toHaveLength(2));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(asked).toEqual(["/apps/app-1", "/apps/app-1/first-run"]);

  status.resolve(answer({ appId: "app-1", complete: true, stages: [] }));
  await page;
  await vi.waitFor(() => expect(asked).toContain("/apps/app-1/keywords"));
});
