export type ChangeTextPartKind = "same" | "removed" | "added";

export interface ChangeTextPart {
  kind: ChangeTextPartKind;
  text: string;
}

const SENTENCE_END = new Set([".", "!", "?", "。", "！", "？"]);

const WHITESPACE = /\s/;

function normalize(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

export function splitChangeTextParts(text: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let index = 0;

  while (index < text.length) {
    const ch = text[index];
    const endsSentence =
      SENTENCE_END.has(ch) &&
      index + 1 < text.length &&
      WHITESPACE.test(text[index + 1]);

    if (endsSentence) {
      let end = index + 1;
      while (
        end < text.length &&
        WHITESPACE.test(text[end]) &&
        text[end] !== "\n"
      ) {
        end += 1;
      }
      while (end < text.length && text[end] === "\n") {
        end += 1;
      }
      parts.push(text.slice(start, end));
      start = end;
      index = end;
      continue;
    }

    if (ch === "\n") {
      let end = index + 1;
      while (end < text.length && text[end] === "\n") {
        end += 1;
      }
      parts.push(text.slice(start, end));
      start = end;
      index = end;
      continue;
    }

    index += 1;
  }

  if (start < text.length) {
    parts.push(text.slice(start));
  }

  return parts;
}

function mergeParts(raw: readonly ChangeTextPart[]): ChangeTextPart[] {
  const merged: ChangeTextPart[] = [];
  for (const part of raw) {
    if (part.text.length === 0) continue;
    const previous = merged.at(-1);
    if (previous && previous.kind === part.kind) {
      previous.text += part.text;
    } else {
      merged.push({ kind: part.kind, text: part.text });
    }
  }
  return merged;
}

function lcsDiff(
  beforeParts: readonly string[],
  afterParts: readonly string[],
): ChangeTextPart[] {
  const beforeLen = beforeParts.length;
  const afterLen = afterParts.length;
  const cols = afterLen + 1;
  const table = new Uint32Array((beforeLen + 1) * cols);

  for (let i = beforeLen - 1; i >= 0; i -= 1) {
    const row = i * cols;
    const nextRow = (i + 1) * cols;
    for (let j = afterLen - 1; j >= 0; j -= 1) {
      if (beforeParts[i] === afterParts[j]) {
        table[row + j] = table[nextRow + j + 1] + 1;
      } else {
        const down = table[nextRow + j];
        const right = table[row + j + 1];
        table[row + j] = down >= right ? down : right;
      }
    }
  }

  const raw: ChangeTextPart[] = [];
  let i = 0;
  let j = 0;

  while (i < beforeLen && j < afterLen) {
    if (beforeParts[i] === afterParts[j]) {
      raw.push({ kind: "same", text: beforeParts[i] });
      i += 1;
      j += 1;
    } else if (table[(i + 1) * cols + j] >= table[i * cols + (j + 1)]) {
      raw.push({ kind: "removed", text: beforeParts[i] });
      i += 1;
    } else {
      raw.push({ kind: "added", text: afterParts[j] });
      j += 1;
    }
  }

  while (i < beforeLen) {
    raw.push({ kind: "removed", text: beforeParts[i] });
    i += 1;
  }

  while (j < afterLen) {
    raw.push({ kind: "added", text: afterParts[j] });
    j += 1;
  }

  return mergeParts(raw);
}

export function diffChangeText(
  before: string,
  after: string,
): ChangeTextPart[] {
  const normalizedBefore = normalize(before);
  const normalizedAfter = normalize(after);

  if (normalizedBefore === normalizedAfter) {
    return normalizedBefore.length === 0
      ? []
      : [{ kind: "same", text: normalizedBefore }];
  }

  const beforeParts = splitChangeTextParts(normalizedBefore);
  const afterParts = splitChangeTextParts(normalizedAfter);

  let prefix = 0;
  while (
    prefix < beforeParts.length &&
    prefix < afterParts.length &&
    beforeParts[prefix] === afterParts[prefix]
  ) {
    prefix += 1;
  }

  let beforeEnd = beforeParts.length;
  let afterEnd = afterParts.length;
  while (
    beforeEnd > prefix &&
    afterEnd > prefix &&
    beforeParts[beforeEnd - 1] === afterParts[afterEnd - 1]
  ) {
    beforeEnd -= 1;
    afterEnd -= 1;
  }

  const raw: ChangeTextPart[] = [];

  for (let i = 0; i < prefix; i += 1) {
    raw.push({ kind: "same", text: beforeParts[i] });
  }

  raw.push(
    ...lcsDiff(
      beforeParts.slice(prefix, beforeEnd),
      afterParts.slice(prefix, afterEnd),
    ),
  );

  for (let i = beforeEnd; i < beforeParts.length; i += 1) {
    raw.push({ kind: "same", text: beforeParts[i] });
  }

  return mergeParts(raw);
}
