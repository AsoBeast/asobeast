#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const file = process.env.FAKE_GITHUB_STATE;
const state = JSON.parse(readFileSync(file, "utf8"));
const args = process.argv.slice(2);

const FLAGS_WITH_VALUE = ["-X", "-f", "-F", "--jq", "--json", "--body"];
const flags = {};
const fields = {};
const words = [];
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (!FLAGS_WITH_VALUE.includes(arg)) {
    if (!arg.startsWith("--")) words.push(arg);
    continue;
  }
  index += 1;
  if (arg === "-f" || arg === "-F") {
    const [key, ...value] = args[index].split("=");
    const text = value.join("=");
    if (key.endsWith("[]")) (fields[key] ??= []).push(text);
    else fields[key] = text;
  } else {
    flags[arg] = args[index];
  }
}

const respond = (value) => {
  const json = JSON.stringify(value);
  process.stdout.write(
    flags["--jq"]
      ? execFileSync("jq", ["-r", flags["--jq"]], { input: json })
      : json,
  );
};
const nodes = (values, toNode) => ({ nodes: values.map(toNode) });
const named = (name) => ({ name });
const user = (login) => ({ login });
const issueOf = (number) =>
  state.issues.find((issue) => issue.number === Number(number));
const pullOf = (number) =>
  state.pulls.find((pull) => pull.number === Number(number));

const stateOf = (item) => item.state ?? "open";

const restIssue = (item) => ({
  number: item.number,
  state: stateOf(item),
  labels: item.labels.map(named),
  assignees: (item.assignees ?? []).map(user),
  ...(state.pulls.includes(item) ? { pull_request: {} } : {}),
});

const restPull = (pull) => ({
  number: pull.number,
  body: pull.body,
  draft: pull.draft ?? false,
  updated_at: pull.updatedAt ?? new Date().toISOString().slice(0, 19) + "Z",
  user: user(pull.author),
  base: {
    ref: pull.base ?? "main",
    repo: { default_branch: "main" },
  },
});

const matches = (item) => {
  const issue = restIssue(item);
  const logins = issue.assignees.map(({ login }) => login);
  const labels = issue.labels.map(({ name }) => name);
  return (
    issue.state === (fields.state ?? "open") &&
    (!fields.labels || labels.includes(fields.labels)) &&
    (!fields.assignee ||
      (fields.assignee === "*"
        ? logins.length > 0
        : logins.includes(fields.assignee)))
  );
};

const graphPull = (pull) => ({
  baseRefName: pull.base ?? "main",
  body: pull.body,
  author: user(pull.author),
  labels: nodes(pull.labels, named),
  closingIssuesReferences: nodes(pull.closes ?? [], (number) => ({
    repository: { nameWithOwner: process.env.GH_REPO },
    assignees: nodes(issueOf(number).assignees ?? [], user),
  })),
});

const graphIssue = (issue) => ({
  labels: nodes(issue.labels, named),
  assignees: nodes(issue.assignees ?? [], user),
  closedByPullRequestsReferences: nodes(
    state.pulls.filter((pull) => pull.closes?.includes(issue.number)),
    (pull) => ({
      state: stateOf(pull).toUpperCase(),
      isDraft: pull.draft ?? false,
      updatedAt: restPull(pull).updated_at,
      author: user(pull.author),
    }),
  ),
});

const save = () => writeFileSync(file, JSON.stringify(state));

const api = () => {
  const path = words[1];
  if (path === "graphql") {
    const repository = { defaultBranchRef: { name: "main" } };
    if (fields.query.includes("pullRequest(number:$n)")) {
      repository.pullRequest = graphPull(pullOf(fields.n));
    } else {
      repository.issue = graphIssue(issueOf(fields.n));
    }
    return respond({ data: { repository } });
  }

  const [resource, number, child, name] = path
    .split("?")[0]
    .split("/")
    .slice(3);
  const method =
    flags["-X"] ?? (Object.keys(fields).length > 0 ? "POST" : "GET");
  if (method === "GET" && resource === "pulls") {
    const wanted = new URLSearchParams(path.split("?")[1]).get("state");
    return respond(
      state.pulls
        .filter((pull) => wanted === "all" || stateOf(pull) === wanted)
        .map(restPull),
    );
  }
  if (method === "GET" && !number) {
    return respond(
      [...state.issues, ...state.pulls].filter(matches).map(restIssue),
    );
  }
  const item = issueOf(number) ?? pullOf(number);
  if (!item) {
    process.stderr.write("gh: Not Found (HTTP 404)\n");
    process.exit(1);
  }
  if (method === "GET") {
    return respond(child === "comments" ? [] : restIssue(item));
  }
  if (child === "labels") {
    const labels = name ? [decodeURIComponent(name)] : fields["labels[]"];
    item.labels = item.labels.filter((existing) => !labels.includes(existing));
    if (method === "POST") item.labels.push(...labels);
    save();
    return respond(item.labels.map(named));
  }
  if (child === "assignees") {
    item.assignees = fields["assignees[]"];
    save();
    return respond(restIssue(item));
  }
  throw new Error(`unexpected gh call: ${args.join(" ")}`);
};

if (words[0] === "api") {
  api();
} else if (words[1] === "view") {
  const pull = pullOf(words[2]);
  const [owner, name] = process.env.GH_REPO.split("/");
  respond({
    state: stateOf(pull).toUpperCase(),
    body: pull.body,
    closingIssuesReferences: (pull.closes ?? []).map((number) => ({
      number,
      repository: { name, owner: { login: owner } },
    })),
  });
} else if (words[1] === "comment") {
  state.comments.push({ on: Number(words[2]), body: flags["--body"] });
  save();
} else {
  throw new Error(`unexpected gh call: ${args.join(" ")}`);
}
