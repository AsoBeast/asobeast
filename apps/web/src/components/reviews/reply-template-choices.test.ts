import { describe, expect, it } from "vitest";
import type { ReviewItem, ReviewReplyTemplate, Store } from "@asobeast/shared";
import {
  leftoverRange,
  templatePreview,
  templatesFor,
  templateValues,
} from "./reply-template-choices";

const template = (name: string, store: Store | null): ReviewReplyTemplate => ({
  id: name,
  name,
  text: `Text of ${name}`,
  store,
  createdAt: "2026-12-18T10:00:00.000Z",
  updatedAt: "2026-12-18T10:00:00.000Z",
});

const review = (over: Partial<ReviewItem>): ReviewItem => ({
  id: "rev-1",
  reviewId: "store-rev-1",
  userName: "Jordan",
  score: 5,
  title: null,
  text: "Lovely.",
  version: "2.1.0",
  reviewedAt: "2026-12-17T12:00:00.000Z",
  repliedAt: null,
  replyText: null,
  reply: null,
  ...over,
});

describe("templatesFor", () => {
  const all = [
    template("Both", null),
    template("Play", "GOOGLE_PLAY"),
    template("Apple", "APP_STORE"),
    template("Every store", null),
  ];

  it("keeps the store's own templates and the ones for both, in order", () => {
    expect(templatesFor(all, "GOOGLE_PLAY").map(({ name }) => name)).toEqual([
      "Both",
      "Play",
      "Every store",
    ]);
    expect(templatesFor(all, "APP_STORE").map(({ name }) => name)).toEqual([
      "Both",
      "Apple",
      "Every store",
    ]);
  });
});

describe("templateValues", () => {
  it("takes the author, the app and the version of the review", () => {
    expect(
      templateValues({
        review: review({}),
        store: "APP_STORE",
        appName: "Nimbus Notes",
      }),
    ).toEqual({ author: "Jordan", app: "Nimbus Notes", version: "2.1.0" });
  });

  it("has no author for the placeholder Google Play prints", () => {
    expect(
      templateValues({
        review: review({ userName: "A Google user" }),
        store: "GOOGLE_PLAY",
        appName: "Nimbus Notes",
      }).author,
    ).toBeNull();
  });

  it("leaves out what is not stored", () => {
    expect(
      templateValues({
        review: review({ userName: null, version: null }),
        store: "APP_STORE",
        appName: null,
      }),
    ).toEqual({ author: null, app: null, version: null });
  });
});

describe("leftoverRange", () => {
  it("spans the first variable in the text, whichever it is", () => {
    const text = "About {version}: thank you, {author}.";
    const [start, end] = leftoverRange(text);

    expect(text.slice(start, end)).toBe("{version}");
  });

  it("is the end of the text when nothing is left over", () => {
    expect(leftoverRange("Thank you.")).toEqual([10, 10]);
  });
});

describe("templatePreview", () => {
  it("puts a short text on one line", () => {
    expect(templatePreview("Hi {author},\n\nthank you.")).toBe(
      "Hi {author}, thank you.",
    );
  });

  it("keeps only the start of a long text", () => {
    const preview = templatePreview("😀".repeat(400));

    expect(Array.from(preview).length).toBeLessThanOrEqual(121);
    expect(preview.endsWith("…")).toBe(true);
  });
});
