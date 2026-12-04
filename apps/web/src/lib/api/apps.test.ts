import type { StoreSearchResult } from "@asobeast/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assignAppFolder,
  createAppFolder,
  deleteAppFolder,
  getAppFolders,
  searchStore,
  updateAppFolder,
} from "./apps";

function stubFetch(answer: unknown): string[] {
  const urls: string[] = [];
  vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
    urls.push(String(input));
    return Promise.resolve(
      new Response(JSON.stringify(answer), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  });
  return urls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const RESULT: StoreSearchResult = {
  storeAppId: "123456789",
  title: "Focus Timer",
  developer: "Acme",
  ratingAvg: 4.6,
  ratingCount: 1200,
  iconUrl: null,
};

describe("searchStore", () => {
  it("searches one store and storefront by name", async () => {
    const urls = stubFetch([RESULT]);

    await expect(
      searchStore("APP_STORE", "us", "focus timer"),
    ).resolves.toEqual([RESULT]);

    const url = new URL(urls[0], "http://localhost");
    expect(url.pathname).toMatch(/\/store\/search$/);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      store: "APP_STORE",
      country: "us",
      q: "focus timer",
    });
  });

  it("sends the limit only when one is given", async () => {
    const urls = stubFetch([]);

    await searchStore("GOOGLE_PLAY", "de", "fokus", 5);

    const url = new URL(urls[0], "http://localhost");
    expect(url.searchParams.get("store")).toBe("GOOGLE_PLAY");
    expect(url.searchParams.get("limit")).toBe("5");
  });
});

describe("app folder API calls", () => {
  it("requests app folders from /app-folders", async () => {
    const urls = stubFetch([]);
    await getAppFolders();
    const url = new URL(urls[0], "http://localhost");
    expect(url.pathname).toMatch(/\/app-folders$/);
  });

  it("posts to /app-folders to create a folder", async () => {
    let capturedBody = "";
    vi.stubGlobal("fetch", (_: RequestInfo | URL, init?: RequestInit) => {
      capturedBody = String(init?.body);
      return Promise.resolve(
        new Response(
          JSON.stringify({
            id: "fld_1",
            name: "Utilities",
            appCount: 0,
            createdAt: "2026-11-20T10:00:00.000Z",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );
    });

    await createAppFolder({ name: "Utilities" });
    expect(JSON.parse(capturedBody)).toEqual({ name: "Utilities" });
  });

  it("patches /app-folders/:id to rename a folder", async () => {
    let capturedBody = "";
    vi.stubGlobal("fetch", (_: RequestInfo | URL, init?: RequestInit) => {
      capturedBody = String(init?.body);
      return Promise.resolve(
        new Response(
          JSON.stringify({
            id: "fld_1",
            name: "Productivity",
            appCount: 0,
            createdAt: "2026-11-20T10:00:00.000Z",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );
    });

    await updateAppFolder("fld_1", { name: "Productivity" });
    expect(JSON.parse(capturedBody)).toEqual({ name: "Productivity" });
  });

  it("sends DELETE to /app-folders/:id to delete a folder", async () => {
    const urls = stubFetch(null);
    await deleteAppFolder("fld_1");
    const url = new URL(urls[0], "http://localhost");
    expect(url.pathname).toMatch(/\/app-folders\/fld_1$/);
  });

  it("puts to /apps/:id/folder to assign or unassign a folder", async () => {
    let capturedBody = "";
    vi.stubGlobal("fetch", (_: RequestInfo | URL, init?: RequestInit) => {
      capturedBody = String(init?.body);
      return Promise.resolve(
        new Response(JSON.stringify({ id: "app_1", folderId: "fld_1" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    });

    await assignAppFolder("app_1", "fld_1");
    expect(JSON.parse(capturedBody)).toEqual({ folderId: "fld_1" });
  });
});
