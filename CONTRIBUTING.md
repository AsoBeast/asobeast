# Contributing to AsoBeast

Thanks for helping. Read the workflow before you write code. Maintainers also read [MAINTAINING.md](MAINTAINING.md).

## The workflow

Every change goes from issue to triage, claim, draft pull request, review and merge.

1. **Issue first.** Every pull request closes an accepted issue with `Closes #123`, or says `Part of #123` when it is one step of a larger issue assigned to you. Only typo and broken link fixes, and pull requests opened by Dependabot or Release Please, need no issue. Search before you open one. Questions go to [Q&A](https://github.com/AsoBeast/asobeast/discussions/categories/q-a), rough ideas to [Ideas](https://github.com/AsoBeast/asobeast/discussions/categories/ideas).
2. **Wait for triage.** A new issue gets `needs triage`. Usually within a week, a maintainer labels it `help wanted` (open to you), keeps it for the maintainers, asks a question, or closes it. A `help wanted` issue says what done looks like, where to start and how to verify. A milestone is the planned release, and its pull requests are reviewed first.
3. **Claim it.** Start a comment with `/take` on a `help wanted` issue with no assignee. If you are new, pick one labelled `good first issue`; for any other, add one line on how you will do it. The issue is yours only once your name shows under **Assignees**. You can have two open issues assigned to you at a time; comment only `/drop` to give one back. After a `/drop`, only a maintainer can assign you that issue again. A pull request that closes a free `help wanted` issue claims it for you when the bot can assign you.
4. **Open a draft pull request early.** An open pull request against `main` that closes the issue, or says `Part of #123` for it, keeps your claim; a draft keeps it only while it has had activity in the last 21 days. Without one, a claim expires after 14 days with no activity on the issue, and after that only a maintainer can reassign you. Any comment on the issue restarts the count.
5. **Get it reviewed.** A maintainer usually gives a first review within a week of you marking it ready. An outside contributor's pull request against `main` that neither closes an issue assigned to you, even after the bot tries to claim one for you, nor says `Part of #123` for one is labelled `unclaimed` and waits until that is sorted; claim the issue, then push or edit the description to check again, or wait for the daily check. A typo or broken link fix needs no issue: a maintainer labels it `no issue needed` instead. For one step of a larger issue, write `Part of #123` in place of `Closes #123`, so the issue stays open for the next step. For two issues, write `Part of` before each number. The issue must already be assigned to you, because only `Closes` claims a free one. Translation pull requests go to the `i18n` branch with `Part of #981`, and the bot does not check them. An outside contributor's pull request labelled `unclaimed` or `waiting for author` that stays idle for 14 days is marked `stale` and closed 7 days later. Drafts are never closed this way. Push or comment to keep it open.

You may use AI tools, but you must understand, run and test every line you submit. Pull requests opened in bulk or by an unattended agent are closed.

## Pull request rules

- **Title**: `type(scope): subject`, lowercase, imperative, no trailing period, at most 72 characters. Types and scopes are in [`commitlint.config.mjs`](commitlint.config.mjs). Pull requests are squash merged: the title becomes the changelog line and the description the commit body.
- **Branch**: `type/kebab-case-slug`, such as `fix/keyword-import-limit`. One issue, one pull request, one logical change.
- **Fixes** add a regression test written from the reported symptom that fails for that reason before the fix: a unit spec for logic, an API e2e spec for a contract or guard, a Playwright spec for a user flow.
- **Visible features** add a line to What's New (see [Versions and What's New](#versions-and-whats-new)).
- **Compatibility**: inside a major version, never remove, rename or narrow the HTTP contract, the `@asobeast/shared` contract types or the MCP tools. Adding is fine, a new value of a response enum included, since a client skips a value it does not know. Schema changes ship as forward Prisma migrations.
- **Code**: no comments anywhere. No `any`, except where an untyped scraper payload enters `apps/api/src/store-providers/` and is mapped to a typed structure at once. Request and response shapes live in `@asobeast/shared`, and Prisma types never leave `apps/api`. Every store request goes through `StoreProvider`, and tests never call a store.

## Setup

You need Node.js 24.9 or newer, pnpm 12, and Docker with Docker Compose.

```bash
git clone https://github.com/AsoBeast/asobeast.git
cd asobeast
pnpm install
pnpm env:dev
docker compose -f docker-compose.dev.yml up -d
pnpm --filter api db:migrate
pnpm dev
```

`pnpm env:dev` writes `.env`, `apps/api/.env` and `apps/web/.env` from the examples and generates development secrets. It never overwrites a file that exists. Never reuse those secrets in a deployed instance.

If `pnpm install` stops with `ERR_PNPM_IGNORED_BUILDS`, a new dependency wants an install script, and pnpm writes a placeholder for it into `allowBuilds` in `pnpm-workspace.yaml`. Set it to `true` only when the package cannot work without its script, as `@prisma/engines` cannot. Set everything else to `false`.

## Commands

| Command                            | Purpose                                 |
| ---------------------------------- | --------------------------------------- |
| `pnpm lint`                        | Lint checks across the monorepo         |
| `pnpm test`                        | Unit tests across the monorepo          |
| `pnpm build`                       | Build every package and application     |
| `pnpm --filter api test:e2e`       | API end-to-end suite                    |
| `pnpm --filter api test:isolation` | Tenancy isolation suite                 |
| `pnpm --filter web test:e2e`       | Browser end-to-end suite                |
| `pnpm test:cov`                    | Unit tests with coverage floors         |
| `pnpm format:check`                | Check formatting without changing files |

Coverage floors are a ratchet. Raise a floor in the pull request that raised the coverage. Lower one only with a written reason in the description: deleting well-covered code counts, awkward tests do not.

## Review and QA before merge

Run three passes, in this order, once the code and its tests are finished. They are written for Claude Code. With other tools, run the equivalent and say so under **How it was checked**.

1. **Agent code review**: `agent-skills:review` and `agent-skills:code-review-and-quality` over the branch. Fix what they find and run them again until nothing new comes up.
2. **OpenCodeReview**: `/open-code-review:review` against `main`.
3. **Manual QA**: a Sonnet 5.5 subagent tests the issue's behaviour and its edge cases on a running stack, through `agent-browser` where it can.

A fix made in any pass reruns both code reviews, so the last review covers the final diff.

## Writing the description

Follow [the template](.github/PULL_REQUEST_TEMPLATE.md) and fit one screen, about 250 words outside `<details>`. It stays in `git log` as the squash commit body.

- **What changes**: one to three sentences on what a person can now do or no longer runs into.
- **Screenshot**: required when the web app looks or behaves differently; a fix shows before and after. Never show customer data, a token or a console key. Attach it with `gh` 2.99 or later:

  ```bash
  gh pr create --body-file body.md --attach './after.png#Discovered tab in the light theme'
  gh pr edit 123 --attach './after.png#Discovered tab in the light theme'
  ```

- **Worth a look**: at most three risky spots, one line each.
- **How it was checked**: what you tested by hand, where, and what you did not run. No CI pass counts.

<details>
<summary>Attaching a screenshot from a fork</summary>

`gh` uploads only for accounts with write access to this repository. From a fork, upload the image against your fork and paste the printed address into `![alt text](…)`:

```bash
FORK=your-name/asobeast
FORK_ID=$(gh api "repos/$FORK" --jq .id)
gh api --method POST -H 'Content-Type: application/octet-stream' \
  "https://uploads.github.com/user-attachments/assets?name=after.png&content_type=image/png&repository_id=$FORK_ID" \
  --input after.png --jq .url
```

The address answers 404 to everyone but you until a description references it. The endpoint is undocumented, so when it refuses, drag the image into the description in the browser instead.

</details>

## Documentation

The Mintlify site lives in `/docs`. It is not a pnpm workspace and has no build step here.

```bash
pnpm docs:dev     # local preview
pnpm docs:check   # mint validate, broken-links and a11y
pnpm docs:prose   # vale, install it with: brew install vale
pnpm docs:format  # Mintlify's canonical MDX formatter
```

Every page needs a `title` and a `description`. Headings use sentence case, prose uses no dash punctuation, and every code block declares a language. Prettier skips `docs/**/*.mdx`, so use `pnpm docs:format`. A new or changed environment variable updates `docs/configuration/reference.mdx` in the same commit. A change to a controller, a DTO or a response shape reruns `pnpm docs:openapi`.

## Fixing a broken parser

A store layout change belongs in one file under `apps/api/src/store-providers/`. Reproduce it against the stored `raw` payload, fix the mapping, and add a unit test built from that recorded payload. Do not widen the fix into other provider or product work.

## Versions and What's New

Release Please owns versions and `CHANGELOG.md`, so never edit either by hand. Mark a breaking change with `feat!` in the title or a `BREAKING CHANGE:` footer, and only for the three surfaces the compatibility promise covers. To ship more than one changelog line, end the description with each extra `feat:` or `fix:` line as its own paragraph.

A `feat` that people can see adds one plain language line under the next version in [`apps/web/src/lib/whats-new/`](apps/web/src/lib/whats-new): no code, paths, variables or issue numbers. `release-notes.test.ts` checks the wording of each entry, not whether a feature has one.

## Licensing of contributions

AsoBeast is [AGPL-3.0-only](LICENSE). The name and logo are covered by [TRADEMARKS.md](TRADEMARKS.md). **There is no contributor licence agreement, and there will not be one.** Opening a pull request licenses your work under AGPL-3.0-only, and no copyright is assigned. Since nobody owns the whole copyright, the project can never be relicensed or sold under a commercial exception. Every hosted service, the maintainers' included, is bound by the same network clause. The hosted service charges for hosting, never for features.
