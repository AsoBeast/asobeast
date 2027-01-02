import { describe, expect, it } from "vitest";
import { diffChangeText, splitChangeTextParts } from "./change-text-diff";

const rebuildBefore = (parts: ReturnType<typeof diffChangeText>) =>
  parts
    .filter((part) => part.kind !== "added")
    .map((part) => part.text)
    .join("");

const rebuildAfter = (parts: ReturnType<typeof diffChangeText>) =>
  parts
    .filter((part) => part.kind !== "removed")
    .map((part) => part.text)
    .join("");

describe("splitChangeTextParts", () => {
  it("splits on sentence endings followed by whitespace and on line breaks", () => {
    expect(
      splitChangeTextParts(
        "First sentence. Second! Third? Fourth.\nBullet one\nBullet two",
      ),
    ).toEqual([
      "First sentence. ",
      "Second! ",
      "Third? ",
      "Fourth.\n",
      "Bullet one\n",
      "Bullet two",
    ]);
  });

  it("splits on CJK sentence endings followed by whitespace", () => {
    expect(splitChangeTextParts("最初の文。 次の文！ 質問？\n最後。")).toEqual([
      "最初の文。 ",
      "次の文！ ",
      "質問？\n",
      "最後。",
    ]);
  });

  it("keeps periods inside numbers or domains intact", () => {
    expect(splitChangeTextParts("Version 2.5.0 is live. Enjoy!")).toEqual([
      "Version 2.5.0 is live. ",
      "Enjoy!",
    ]);
  });
});

describe("diffChangeText", () => {
  it("returns one same part for identical texts", () => {
    const text = "Stay focused every day. Track your sessions.\nBuild habits.";
    expect(diffChangeText(text, text)).toEqual([{ kind: "same", text }]);
  });

  it("returns an empty list when both sides are empty", () => {
    expect(diffChangeText("", "")).toEqual([]);
  });

  it("marks a removed sentence between unchanged sentences", () => {
    const before = "Keep first. Drop this sentence now. Keep last.";
    const after = "Keep first. Keep last.";

    expect(diffChangeText(before, after)).toEqual([
      { kind: "same", text: "Keep first. " },
      { kind: "removed", text: "Drop this sentence now. " },
      { kind: "same", text: "Keep last." },
    ]);
  });

  it("marks an added sentence between unchanged sentences", () => {
    const before = "Keep first. Keep last.";
    const after = "Keep first. Add a brand new sentence. Keep last.";

    expect(diffChangeText(before, after)).toEqual([
      { kind: "same", text: "Keep first. " },
      { kind: "added", text: "Add a brand new sentence. " },
      { kind: "same", text: "Keep last." },
    ]);
  });

  it("marks a replaced sentence with removed before added", () => {
    const before = "Intro stays. Old wording goes here. Outro stays.";
    const after = "Intro stays. New wording replaces it. Outro stays.";

    expect(diffChangeText(before, after)).toEqual([
      { kind: "same", text: "Intro stays. " },
      { kind: "removed", text: "Old wording goes here. " },
      { kind: "added", text: "New wording replaces it. " },
      { kind: "same", text: "Outro stays." },
    ]);
  });

  it("preserves line breaks across bullet lists", () => {
    const before = "Features:\n- Pomodoro timer\n- Weekly charts\n- Dark theme";
    const after =
      "Features:\n- Pomodoro timer\n- Live focus sessions\n- Widgets";

    const parts = diffChangeText(before, after);

    expect(parts).toEqual([
      { kind: "same", text: "Features:\n- Pomodoro timer\n" },
      { kind: "removed", text: "- Weekly charts\n- Dark theme" },
      { kind: "added", text: "- Live focus sessions\n- Widgets" },
    ]);
    expect(rebuildBefore(parts)).toBe(before);
    expect(rebuildAfter(parts)).toBe(after);
  });

  it("marks one changed line between unchanged lines cleanly", () => {
    const before = "Features:\n- Pomodoro timer\n- Weekly charts";
    const after = "Features:\n- Pomodoro timer\n- Live focus sessions";

    expect(diffChangeText(before, after)).toEqual([
      { kind: "same", text: "Features:\n- Pomodoro timer\n" },
      { kind: "removed", text: "- Weekly charts" },
      { kind: "added", text: "- Live focus sessions" },
    ]);
  });

  it("normalises CRLF line endings to LF", () => {
    const before = "First line.\r\nSecond line.\r\n";
    const after = "First line.\nSecond line.\nThird line.\n";

    const parts = diffChangeText(before, after);

    expect(parts).toEqual([
      { kind: "same", text: "First line.\nSecond line.\n" },
      { kind: "added", text: "Third line.\n" },
    ]);
    expect(rebuildBefore(parts)).toBe("First line.\nSecond line.\n");
    expect(rebuildAfter(parts)).toBe(
      "First line.\nSecond line.\nThird line.\n",
    );
  });

  it("marks the full new text as added when before is empty", () => {
    const after = "Plan your day. Stay calm.";
    expect(diffChangeText("", after)).toEqual([{ kind: "added", text: after }]);
  });

  it("marks the full old text as removed when after is empty", () => {
    const before = "Old short description.";
    expect(diffChangeText(before, "")).toEqual([
      { kind: "removed", text: before },
    ]);
  });

  it("preserves Cyrillic and emoji without splitting surrogate pairs", () => {
    const before =
      "Таймер фокусировки 🍅 для учёбы.\nСтарая фраза 🚀 для теста! Конец.";
    const after =
      "Таймер фокусировки 🍅 для работы.\nСтарая фраза 🚀 для теста! Новый блок ✨.";

    const parts = diffChangeText(before, after);

    expect(parts).toEqual([
      { kind: "removed", text: "Таймер фокусировки 🍅 для учёбы.\n" },
      { kind: "added", text: "Таймер фокусировки 🍅 для работы.\n" },
      { kind: "same", text: "Старая фраза 🚀 для теста! " },
      { kind: "removed", text: "Конец." },
      { kind: "added", text: "Новый блок ✨." },
    ]);
    expect(rebuildBefore(parts)).toBe(before);
    expect(rebuildAfter(parts)).toBe(after);
  });

  it("rebuilds both sides verbatim and stays fast on two 4,000 character texts", () => {
    const shared = Array.from(
      { length: 120 },
      (_, index) =>
        `Sentence ${index} explains how daily focus sessions build steady habits. `,
    );
    const beforeSentences = [...shared];
    beforeSentences.splice(30, 1, "Old tip about morning routines. ");
    beforeSentences.splice(80, 0, "Legacy note removed in the new listing. ");
    const afterSentences = [...shared];
    afterSentences.splice(30, 1, "New tip about calm evening reviews. ");
    afterSentences.splice(
      95,
      0,
      "Added section covering home screen widgets. ",
    );

    const before = beforeSentences.join("");
    const after = afterSentences.join("");

    expect(before.length).toBeGreaterThan(4000);
    expect(after.length).toBeGreaterThan(4000);

    const startedAt = performance.now();
    const parts = diffChangeText(before, after);
    const elapsedMs = performance.now() - startedAt;

    expect(rebuildBefore(parts)).toBe(before);
    expect(rebuildAfter(parts)).toBe(after);
    expect(parts.some((part) => part.kind === "removed")).toBe(true);
    expect(parts.some((part) => part.kind === "added")).toBe(true);
    expect(elapsedMs).toBeLessThan(200);
  });

  it("handles two completely different 4,000 character texts quickly", () => {
    const before = Array.from(
      { length: 200 },
      (_, index) => `Old sentence number ${index} with enough words. `,
    ).join("");
    const after = Array.from(
      { length: 200 },
      (_, index) => `New sentence number ${index} with fresh copy. `,
    ).join("");

    expect(before.length).toBeGreaterThan(4000);
    expect(after.length).toBeGreaterThan(4000);

    const startedAt = performance.now();
    const parts = diffChangeText(before, after);
    const elapsedMs = performance.now() - startedAt;

    expect(parts).toEqual([
      { kind: "removed", text: before },
      { kind: "added", text: after },
    ]);
    expect(elapsedMs).toBeLessThan(200);
  });
});
