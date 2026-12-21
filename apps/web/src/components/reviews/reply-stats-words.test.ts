import { describe, expect, it } from "vitest";
import {
  replyPercent,
  replyRateNote,
  replyTimeNote,
  replyTimeWords,
  starRepliesWords,
} from "./reply-stats-words";

describe("replyPercent", () => {
  it.each([
    [0, 0, null],
    [0, 300, 0],
    [1, 300, 1],
    [24, 30, 80],
    [299, 300, 99],
    [300, 300, 100],
  ])("reads %i of %i as %s", (replied, reviews, percent) => {
    expect(replyPercent({ reviews, replied })).toBe(percent);
  });
});

describe("replyRateNote", () => {
  it.each([
    [24, 30, "24 of 30 reviews · 6 without a reply"],
    [0, 1, "0 of 1 review · 1 without a reply"],
    [30, 30, "30 of 30 reviews"],
    [1_200, 1_500, "1,200 of 1,500 reviews · 300 without a reply"],
  ])("words %i of %i", (replied, reviews, note) => {
    expect(replyRateNote({ reviews, replied })).toBe(note);
  });
});

describe("replyTimeWords", () => {
  it.each([
    [0, "Under a minute"],
    [29, "Under a minute"],
    [60, "1 minute"],
    [89, "1 minute"],
    [2_100, "35 minutes"],
    [3_590, "1 hour"],
    [50_400, "14 hours"],
    [172_740, "2 days"],
    [302_400, "3.5 days"],
    [31_536_000, "365 days"],
  ])("words %i seconds", (seconds, words) => {
    expect(replyTimeWords(seconds)).toBe(words);
  });
});

describe("replyTimeNote", () => {
  it.each([
    [0, "It needs 5 replies"],
    [4, "4 of the 5 replies it needs"],
    [5, "Half of 5 replies were faster"],
    [24, "Half of 24 replies were faster"],
    [1_200, "Half of 1,200 replies were faster"],
  ])("words %i timed replies", (timedReplies, note) => {
    expect(replyTimeNote(timedReplies)).toBe(note);
  });
});

describe("starRepliesWords", () => {
  it.each([
    [1, 5, 4, "1 star: 4 of 5 reviews have a reply"],
    [2, 1, 0, "2 stars: 0 of 1 review has a reply"],
    [4, 0, 0, "4 stars: no reviews"],
  ])("words %i stars with %i reviews", (score, reviews, replied, words) => {
    expect(starRepliesWords({ score, reviews, replied })).toBe(words);
  });
});
