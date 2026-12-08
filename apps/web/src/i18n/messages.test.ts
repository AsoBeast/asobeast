import type { Locale, MessageCatalog } from "@asobeast/shared";
import { describe, expect, it, vi } from "vitest";
import { ENGLISH } from "./english";
import { importCatalog, messagesOf, overEnglish } from "./messages";

const LATER_LOCALE = "zz" as Locale;

describe("messagesOf", () => {
  it("answers the English catalog itself for English", async () => {
    const load = vi.fn();

    expect(await messagesOf("en", load)).toBe(ENGLISH);
    expect(load).not.toHaveBeenCalled();
  });

  it("derives the pseudo locale from English without reading a file", async () => {
    const load = vi.fn();

    expect(await messagesOf("en-XA", load)).toEqual({
      common: { signOut: "[Šíğñ óûţ one]" },
    });
    expect(load).not.toHaveBeenCalled();
  });

  it("words a released locale from its own catalog", async () => {
    const load = vi.fn(async () => ({ signOut: "Wyloguj" }));

    expect(await messagesOf(LATER_LOCALE, load)).toEqual({
      common: { signOut: "Wyloguj" },
    });
    expect(load).toHaveBeenCalledExactlyOnceWith(LATER_LOCALE, "common");
  });

  it("keeps English for a namespace the locale has not started", async () => {
    expect(await messagesOf(LATER_LOCALE, async () => ({}))).toEqual(ENGLISH);
  });
});

describe("overEnglish", () => {
  const english = {
    signOut: "Sign out",
    plan: { name: "Plan", renews: "Renews {date}" },
  };

  it.each<[string, MessageCatalog, MessageCatalog]>([
    [
      "a message the locale lacks",
      { plan: { name: "Plan PL" } },
      {
        signOut: "Sign out",
        plan: { name: "Plan PL", renews: "Renews {date}" },
      },
    ],
    [
      "a key English does not have",
      { signOut: "Wyloguj", gone: "Stare" },
      {
        signOut: "Wyloguj",
        plan: english.plan,
      },
    ],
    [
      "a group where English holds a message",
      { signOut: { now: "Teraz" } },
      english,
    ],
    ["a message the locale left empty", { signOut: "" }, english],
    ["a message where English holds a group", { plan: "Plan" }, english],
    [
      "an empty value where English holds a group",
      { plan: null } as unknown as MessageCatalog,
      english,
    ],
  ])("keeps English for %s", (_case, translated, worded) => {
    expect(overEnglish(english, translated)).toEqual(worded);
  });
});

describe("importCatalog", () => {
  it("reads a namespace from the folder of its locale", async () => {
    expect(await importCatalog("en", "common")).toEqual(ENGLISH.common);
  });

  it("answers nothing for a locale or a namespace without a file", async () => {
    expect(await importCatalog("en-XA", "common")).toEqual({});
    expect(await importCatalog("en", "nothing")).toEqual({});
  });
});
