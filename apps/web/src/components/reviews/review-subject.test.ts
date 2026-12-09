import { describe, expect, it } from "vitest";
import type { ReviewItem } from "@asobeast/shared";
import {
  reviewActionLabel,
  reviewSubject,
  reviewTwins,
} from "./review-subject";

const jordan = {
  score: 2,
  userName: "Jordan",
  reviewedAt: "2026-10-03T12:00:00.000Z",
};

describe("reviewSubject", () => {
  it("names a review by its stars, its author and its day", () => {
    expect(reviewSubject(jordan, "UTC")).toBe(
      "2 star review by Jordan on Oct 3, 2026",
    );
  });

  it("calls a review without an author anonymous, as the card does", () => {
    expect(reviewSubject({ ...jordan, userName: null }, "UTC")).toBe(
      "2 star review by Anonymous on Oct 3, 2026",
    );
  });

  it("leaves the day out when the store sent none", () => {
    expect(reviewSubject({ ...jordan, reviewedAt: null }, "UTC")).toBe(
      "2 star review by Jordan",
    );
  });
});

describe("reviewSubject in the viewer's zone", () => {
  it.each([
    ["America/Los_Angeles", "2026-07-11T03:00:00.000Z", "Jul 10, 2026"],
    ["Pacific/Kiritimati", "2026-07-10T11:00:00.000Z", "Jul 11, 2026"],
    ["UTC", "2026-07-11T03:00:00.000Z", "Jul 11, 2026"],
  ])("names the day in %s", (zone, reviewedAt, day) => {
    expect(reviewSubject({ ...jordan, reviewedAt }, zone)).toBe(
      `2 star review by Jordan on ${day}`,
    );
  });
});

describe("reviewActionLabel", () => {
  it("starts with the action so the visible text is part of the name", () => {
    expect(reviewActionLabel("Reply to", jordan, "UTC")).toBe(
      "Reply to the 2 star review by Jordan on Oct 3, 2026",
    );
  });
});

type Subject = Pick<ReviewItem, "score" | "userName" | "reviewedAt">;

const googleUser: Subject = {
  score: 1,
  userName: "A Google user",
  reviewedAt: "2026-10-12T12:00:00.000Z",
};

const review = (id: string, fields: Partial<Subject> = {}) => ({
  id,
  ...googleUser,
  ...fields,
});

describe("reviewSubject with a twin", () => {
  it("adds the position among reviews that share the name", () => {
    expect(reviewSubject(googleUser, "UTC", { rank: 2, of: 3 })).toBe(
      "1 star review by A Google user on Oct 12, 2026 (2 of 3)",
    );
  });
});

describe("reviewActionLabel with a twin", () => {
  it("keeps the action first and puts the position last", () => {
    expect(
      reviewActionLabel("Reply to", googleUser, "UTC", { rank: 1, of: 2 }),
    ).toBe(
      "Reply to the 1 star review by A Google user on Oct 12, 2026 (1 of 2)",
    );
  });
});

describe("reviewTwins", () => {
  it("numbers reviews that share stars, author and day in list order", () => {
    const twins = reviewTwins([review("a"), review("b"), review("c")], "UTC");

    expect(twins.get("a")).toEqual({ rank: 1, of: 3 });
    expect(twins.get("b")).toEqual({ rank: 2, of: 3 });
    expect(twins.get("c")).toEqual({ rank: 3, of: 3 });
  });

  it("leaves a review without a twin out", () => {
    const twins = reviewTwins(
      [
        review("a"),
        review("b", { userName: "Casey" }),
        review("c", { score: 5 }),
        review("d", { reviewedAt: "2026-10-13T12:00:00.000Z" }),
      ],
      "UTC",
    );

    expect(twins.size).toBe(0);
  });

  it("treats the time of day as the same day", () => {
    const twins = reviewTwins(
      [
        review("a", { reviewedAt: "2026-10-12T00:00:01.000Z" }),
        review("b", { reviewedAt: "2026-10-12T23:59:59.000Z" }),
      ],
      "UTC",
    );

    expect(twins.get("b")).toEqual({ rank: 2, of: 2 });
  });

  it("tells twins apart by the viewer's day", () => {
    const list = [
      review("a", { reviewedAt: "2026-10-12T05:00:00.000Z" }),
      review("b", { reviewedAt: "2026-10-12T09:00:00.000Z" }),
    ];

    expect(reviewTwins(list, "UTC").size).toBe(2);
    expect(reviewTwins(list, "America/Los_Angeles").size).toBe(0);
  });

  it("reads a missing author as the anonymous one the card shows", () => {
    const twins = reviewTwins(
      [review("a", { userName: null }), review("b", { userName: null })],
      "UTC",
    );

    expect(twins.get("a")).toEqual({ rank: 1, of: 2 });
  });

  it("counts separately for each group of twins", () => {
    const twins = reviewTwins(
      [
        review("a"),
        review("x", { userName: "Casey" }),
        review("b"),
        review("y", { userName: "Casey" }),
      ],
      "UTC",
    );

    expect(twins.get("b")).toEqual({ rank: 2, of: 2 });
    expect(twins.get("y")).toEqual({ rank: 2, of: 2 });
  });

  it("gives every name in a list a different text", () => {
    const list = [review("a"), review("b"), review("c", { userName: "Casey" })];
    const twins = reviewTwins(list, "UTC");
    const names = list.map((item) =>
      reviewSubject(item, "UTC", twins.get(item.id)),
    );

    expect(new Set(names).size).toBe(list.length);
  });
});
