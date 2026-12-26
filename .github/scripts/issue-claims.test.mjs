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

function run(step, { issues = [], pulls, association = "CONTRIBUTOR" }) {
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
        ASSOCIATION: association,
      },
      stdio: ["ignore", "ignore", "pipe"],
    });
    const state = JSON.parse(readFileSync(file, "utf8"));
    return {
      issue: state.issues[0],
      issues: state.issues,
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

for (const reference of [
  "part of: #936",
  "Part of issue #936",
  "**Part of** #936",
  "**Part of:** #936",
  "_Part of #936_",
  "Part of **#936**",
  "Part of [#936](https://github.com/AsoBeast/asobeast/issues/936)",
  "Part of AsoBeast/asobeast#936",
  "Part of https://github.com/AsoBeast/asobeast/issues/936",
  "Part of <https://github.com/asobeast/asobeast/issues/936>",
  "Closes nothing yet.\r\n\r\nPart of #936.\r\n",
]) {
  test(`a step written as ${JSON.stringify(reference)} is claimed`, () => {
    const { issue: pinned, labels } = run(CLAIM, {
      issues: [issue()],
      pulls: [pull({ body: reference })],
    });

    assert.deepEqual(labels, ["community"]);
    assert.deepEqual(pinned.labels, ["in progress"]);
  });
}

test("a step of two issues pins the ones its author holds", () => {
  const { issues, labels } = run(CLAIM, {
    issues: [
      issue(),
      issue({ number: 937 }),
      issue({ number: 938, assignees: ["other"] }),
    ],
    pulls: [pull({ body: "Part of #936\nPart of #937, part of #938" })],
  });

  assert.deepEqual(labels, ["community"]);
  assert.deepEqual(
    issues.map((item) => item.labels),
    [["in progress"], ["in progress"], []],
  );
});

for (const list of ["#936, #937", "#936 and #937", "#936/#937"]) {
  test(`only the first number of ${list} follows part of`, () => {
    const { issues } = run(CLAIM, {
      issues: [issue(), issue({ number: 937 })],
      pulls: [pull({ body: `Part of ${list}` })],
    });

    assert.deepEqual(
      issues.map((item) => item.labels),
      [["in progress"], []],
    );
  });
}

test("a pull request can close one issue and be a step of another", () => {
  const { issues, labels } = run(CLAIM, {
    issues: [
      issue({ assignees: [], labels: ["help wanted"] }),
      issue({ number: 937 }),
    ],
    pulls: [pull({ body: "Closes #936\nPart of #937", closes: [936] })],
  });

  assert.deepEqual(labels, ["community"]);
  assert.deepEqual(
    issues.map((item) => item.labels),
    [["help wanted", "claimed", "in progress"], ["in progress"]],
  );
});

test("a step by a team member pins the issue and gets no label", () => {
  const { issue: pinned, labels } = run(CLAIM, {
    issues: [issue()],
    pulls: [pull({ labels: [] })],
    association: "MEMBER",
  });

  assert.deepEqual(labels, []);
  assert.deepEqual(pinned.labels, ["in progress"]);
});

for (const [name, overrides] of [
  ["a merged step", {}],
  ["a closed pull request without an issue", { state: "closed", body: "" }],
  [
    "a closed pull request that closes a free issue",
    { state: "closed", body: "Closes #936", closes: [936] },
  ],
]) {
  test(`an edit of ${name} changes nothing`, () => {
    const free = { assignees: [], labels: ["help wanted"] };
    const issues = [issue(overrides.closes ? free : {})];
    const before = structuredClone(issues[0]);

    const {
      issue: after,
      labels,
      comments,
    } = run(CLAIM, {
      issues,
      pulls: [pull({ state: "merged", ...overrides })],
    });

    assert.deepEqual(after, before);
    assert.deepEqual(labels, ["community"]);
    assert.deepEqual(comments, []);
  });
}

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
  ["a number inside a word", [issue()], "Part of #936abc"],
  ["another repository", [issue()], "Part of other/asobeast#936"],
  [
    "an issue of another repository",
    [issue()],
    "Part of https://github.com/AsoBeast/asobeast-docs/issues/936",
  ],
  [
    "a pull request",
    [issue()],
    "Part of https://github.com/AsoBeast/asobeast/pull/936",
  ],
  ["a number named later", [issue()], "Part of #12. Stacked on #936"],
  ["a number too long for an issue", [issue()], `Part of #936${"0".repeat(9)}`],
  ["a counterpart", [issue()], "The counterpart of #936"],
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

test("a step of a pull request assigned to its author is flagged", () => {
  const { labels } = run(CLAIM, {
    pulls: [
      pull({ body: "Part of #937" }),
      pull({ number: 937, assignees: [AUTHOR] }),
    ],
  });

  assert.deepEqual(labels, ["community", "unclaimed"]);
});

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

for (const body of ["", "Part of #12"]) {
  test(`the sweep flags ${JSON.stringify(body)} while its author holds another issue`, () => {
    const { labels } = run(FLAGS, {
      issues: [issue()],
      pulls: [pull({ body })],
    });

    assert.deepEqual(labels, ["community", "unclaimed"]);
  });
}

test("the sweep survives thousands of assigned issues", () => {
  const others = Array.from({ length: 5000 }, (_, index) =>
    issue({ number: 100000 + index, assignees: ["other"] }),
  );

  const { labels, comments } = run(FLAGS, {
    issues: [issue(), ...others],
    pulls: [pull()],
  });

  assert.deepEqual(labels, ["community"]);
  assert.deepEqual(comments, []);
});

test("the sweep unpins an issue nobody holds", () => {
  const { issue: swept } = run(PINS, {
    issues: [issue({ assignees: [], labels: ["in progress"] })],
    pulls: [pull()],
  });

  assert.deepEqual(swept.labels, []);
});

test("the sweep survives pull requests that name thousands of issues", () => {
  const body = Array.from(
    { length: 400 },
    (_, index) => `Part of #${100000 + index}`,
  ).join("\n");
  const flood = Array.from({ length: 60 }, (_, index) =>
    pull({ number: 2000 + index, author: "other", body }),
  );

  const { issue: pinned } = run(PINS, {
    issues: [issue()],
    pulls: [pull(), ...flood],
  });

  assert.deepEqual(pinned.labels, ["in progress"]);
});

for (const [name, pulls, pinned] of [
  ["an open step by its assignee", [pull()], true],
  ["an active draft step", [pull({ draft: true })], true],
  ["an idle draft step", [pull({ draft: true, updatedAt: LONG_AGO })], false],
  ["a step of another issue", [pull({ body: "Part of #937" })], false],
  ["a step by someone else", [pull({ author: "other" })], false],
  ["a merged step", [pull({ state: "merged" })], false],
  [
    "a closed pull request that closes it",
    [pull({ state: "closed", body: "", closes: [936] })],
    false,
  ],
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
