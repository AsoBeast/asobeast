import { describe, expect, it } from "vitest";
import {
  countChars,
  REVIEW_REPLY_LIMITS,
  unknownReplyVariables,
} from "@asobeast/shared";
import {
  changedFields,
  playLimitNote,
  REPLY_TEMPLATE_EXAMPLES,
} from "./reply-template-form";

describe("REPLY_TEMPLATE_EXAMPLES", () => {
  it.each(REPLY_TEMPLATE_EXAMPLES)(
    "$name can be saved, fits Google Play and asks for no rating",
    ({ text }) => {
      expect(unknownReplyVariables(text)).toEqual([]);
      expect(countChars(text)).toBeLessThanOrEqual(
        REVIEW_REPLY_LIMITS.GOOGLE_PLAY,
      );
      expect(text).not.toMatch(/\brate\b|rating|stars|review us/i);
    },
  );

  it("offers four of them, each with its own name", () => {
    expect(REPLY_TEMPLATE_EXAMPLES.map(({ name }) => name)).toEqual([
      "Thanks",
      "Bug noted",
      "Fixed since your version",
      "Billing help",
    ]);
  });
});

describe("changedFields", () => {
  const before = { name: "Thanks", text: "Thank you", store: null };

  it("names only what was changed", () => {
    expect(changedFields(before, { ...before, store: "APP_STORE" })).toEqual({
      store: "APP_STORE",
    });
    expect(
      changedFields(
        { ...before, store: "APP_STORE" },
        { name: "Thanks a lot", text: "Thank you", store: null },
      ),
    ).toEqual({ name: "Thanks a lot", store: null });
  });

  it("answers nothing for an untouched form", () => {
    expect(changedFields(before, { ...before })).toBeNull();
  });
});

describe("playLimitNote", () => {
  const note =
    "Google Play shows at most 350 characters. A longer reply cannot be posted there.";

  it("warns over 350 characters for Google Play and for both stores", () => {
    expect(playLimitNote("a".repeat(351), "GOOGLE_PLAY")).toBe(note);
    expect(playLimitNote("a".repeat(351), null)).toBe(note);
  });

  it("is quiet at 350 and for the App Store", () => {
    expect(playLimitNote("a".repeat(350), "GOOGLE_PLAY")).toBeNull();
    expect(playLimitNote("a".repeat(350), null)).toBeNull();
    expect(playLimitNote("a".repeat(351), "APP_STORE")).toBeNull();
  });
});
