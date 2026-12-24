import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const workflow = readFileSync(
  new URL("../workflows/issue-claims.yml", import.meta.url),
  "utf8",
);
const FAKE_GH = fileURLToPath(new URL("fixtures/fake-gh.mjs", import.meta.url));

const CLAIM = "Claim the issue, pin the claim or flag the pull request";
const FLAGS = "Match unclaimed flags to the claims of community pull requests";
const PINS = "Match pins to open claimant pull requests";

const AUTHOR = "contributor";
const LONG_AGO = "2020-01-01T00:00:00Z";

const workflowEnv = Object.fromEntries(
  [...workflow.matchAll(/^ +([A-Z][A-Z_]+): (.+)$/gm)]
    .filter(([, , value]) => !value.includes("${{"))
    .map(([, key, value]) => [
      key,
      value.replace(/^'(.*)'$/, "$1").replaceAll("''", "'"),
    ]),
);

function scriptOf(step) {
  const lines = workflow.split("\n");
  const named = lines.findIndex((line) => line.trim() === `- name: ${step}`);
  assert.notEqual(named, -1, `no step named ${step}`);
  const start = lines.findIndex(
    (line, index) => index > named && line.trim() === "run: |",
  );
  const indent = lines[start].indexOf("run:") + 2;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(
    (line) => line.trim() !== "" && line.search(/\S/) < indent,
  );
  return rest
    .slice(0, end === -1 ? rest.length : end)
    .map((line) => line.slice(indent))
    .join("\n");
}

function run(step, { issues = [], pulls }) {
  const folder = mkdtempSync(join(tmpdir(), "issue-claims-"));
  const file = join(folder, "state.json");
  try {
    writeFileSync(file, JSON.stringify({ issues, pulls, comments: [] }));
    symlinkSync(FAKE_GH, join(folder, "gh"));
    execFileSync("bash", ["-c", scriptOf(step)], {
      env: {
        ...workflowEnv,
        PATH: `${folder}:${process.env.PATH}`,
        FAKE_GITHUB_STATE: file,
        GH_REPO: "AsoBeast/asobeast",
        PR: String(pulls[0].number),
        AUTHOR,
        ASSOCIATION: "CONTRIBUTOR",
      },
      stdio: ["ignore", "ignore", "pipe"],
    });
    const state = JSON.parse(readFileSync(file, "utf8"));
    return {
      issue: state.issues[0],
      labels: state.pulls[0].labels,
      comments: state.comments,
    };
  } finally {
    rmSync(folder, { recursive: true });
  }
}

const issue = (overrides = {}) => ({
  number: 936,
  labels: [],
  assignees: [AUTHOR],
  ...overrides,
});
const pull = (overrides = {}) => ({
  number: 1220,
  author: AUTHOR,
  labels: ["community"],
  body: "Part of #936\n\n## What changes",
  ...overrides,
});

test("a step of an issue assigned to its author is claimed and pins the issue", () => {
  const {
    issue: pinned,
    labels,
    comments,
  } = run(CLAIM, {
    issues: [issue()],
    pulls: [pull({ labels: ["community", "unclaimed", "stale"] })],
  });

  assert.deepEqual(labels, ["community"]);
  assert.deepEqual(pinned.labels, ["in progress"]);
  assert.deepEqual(comments, []);
});

for (const [name, issues, body] of [
  ["an issue assigned to someone else", [issue({ assignees: ["other"] })]],
  [
    "an issue nobody holds",
    [issue({ assignees: [], labels: ["help wanted"] })],
  ],
  ["a closed issue", [issue({ state: "closed" })]],
  ["an issue that does not exist", []],
  ["an issue only a hidden comment names", [issue()], "<!-- Part of\n#936 -->"],
  ["a longer number", [issue()], "Part of #9361"],
  ["no issue", [issue()], ""],
  ["no issue in an empty description", [issue()], null],
]) {
  test(`a step of ${name} is flagged and claims nothing`, () => {
    const description = body === undefined ? "Part of #936" : body;
    const state = { issues, pulls: [pull({ body: description })] };
    const before = structuredClone(issues[0]);

    const { issue: after, labels, comments } = run(CLAIM, state);

    assert.deepEqual(labels, ["community", "unclaimed"]);
    assert.deepEqual(after, before);
    assert.equal(comments.length, 1);
  });
}

test("a pull request that closes a free issue still claims it", () => {
  const { issue: claimed, labels } = run(CLAIM, {
    issues: [issue({ assignees: [], labels: ["help wanted"] })],
    pulls: [pull({ body: "Closes #936", closes: [936] })],
  });

  assert.deepEqual(claimed.assignees, [AUTHOR]);
  assert.deepEqual(claimed.labels, ["help wanted", "claimed", "in progress"]);
  assert.deepEqual(labels, ["community"]);
});

test("the sweep clears the flag of a step assigned to its author", () => {
  const { labels } = run(FLAGS, {
    issues: [issue()],
    pulls: [pull({ labels: ["community", "unclaimed", "stale"] })],
  });

  assert.deepEqual(labels, ["community"]);
});

test("the sweep never flags a step assigned to its author", () => {
  const { labels, comments } = run(FLAGS, {
    issues: [issue()],
    pulls: [pull()],
  });

  assert.deepEqual(labels, ["community"]);
  assert.deepEqual(comments, []);
});

test("the sweep flags a step once its issue belongs to someone else", () => {
  const { labels, comments } = run(FLAGS, {
    issues: [issue({ assignees: ["other"] })],
    pulls: [pull()],
  });

  assert.deepEqual(labels, ["community", "unclaimed"]);
  assert.equal(comments.length, 1);
});

for (const [name, pulls, pinned] of [
  ["an open step by its assignee", [pull()], true],
  ["an active draft step", [pull({ draft: true })], true],
  ["an idle draft step", [pull({ draft: true, updatedAt: LONG_AGO })], false],
  ["a step by someone else", [pull({ author: "other" })], false],
  ["a step against another branch", [pull({ base: "i18n" })], false],
  ["a pull request that closes it", [pull({ body: "", closes: [936] })], true],
  ["no description", [pull({ body: null })], false],
]) {
  test(`the sweep ${pinned ? "pins" : "unpins"} a claim with ${name}`, () => {
    for (const labels of [[], ["claimed"], ["claimed", "in progress"]]) {
      const { issue: swept } = run(PINS, {
        issues: [issue({ labels })],
        pulls,
      });

      assert.equal(swept.labels.includes("in progress"), pinned);
    }
  });
}
