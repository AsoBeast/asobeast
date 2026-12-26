# Maintaining AsoBeast

This page covers maintainer work and assumes everything in [CONTRIBUTING.md](CONTRIBUTING.md).

## Triage

Aim to triage every new issue within a week, then remove `needs triage`. Leave it in one state:

- **`help wanted`**: open to contributors. Add it only once the issue states the outcome, where to start and how to verify, the fields of the Agent task template. Add `good first issue` too when it is small.
- **Reserved**: assigned to a maintainer, or in a milestone without `help wanted`. Remove `help wanted` when a maintainer takes an issue. Keep it on an issue a contributor holds: the bot reads `/drop`, `/assign` and `/unassign` only on issues that carry `help wanted`, so remove the claim first.
- **A question**: keep `needs triage` until it is answered.
- **Closed**: duplicate, out of scope or not planned.

A milestone is one release. An issue that misses the cut moves to the next milestone, and its claim stays while a pull request is open. Aim to give a first review within a week of a pull request being marked ready. After a review that asks for changes, label the pull request `waiting for author`, and remove the label when the author answers.

Open work for a Claude Code cloud session with the **Agent task** template; the cloud sessions section of `AGENTS.md` covers the environment.

## Claims and the bot

`.github/workflows/issue-claims.yml` runs the claim rules from CONTRIBUTING.md:

- `/take` on an open `help wanted` issue with no assignee assigns the commenter and adds `claimed`. A `/take` is refused while the commenter has two open issues assigned, counting issues a maintainer assigned. `/drop` releases a claim.
- The bot runs only when a comment starts with a command, so a path or a link in an ordinary comment never triggers one. It then searches the whole comment, `/take` before `/drop`, and ignores a maintainer's comment that contains either. Send `/drop`, `/assign @user` and `/unassign @user` alone and explain in a second comment. A `/take` comment can carry the claimer's plan after the command. Maintainers named in the workflow's `maintainers` input can `/assign @user` and `/unassign @user`. Unassign a claim whose plan is off, and say why in a separate comment.
- A claim on an issue with no activity for 14 days is released, without a reminder. The workflow sets `days_until_unassign` to 15 because the action rounds a started day up. Activity means any update to the issue, so any comment, label change or assignment by anyone restarts the count. Its holder cannot `/take` it again, and neither can someone who gave it back with `/drop`, so a maintainer reassigns it by hand if the work should continue. The action behind `/take` also refuses a person when any comment on the issue reads `/unassign @` and their name, whoever wrote it; reassign them with `/assign @user`.
- When the assignee, team member or not, opens a pull request that closes the issue, the issue gets `in progress`, which stops the expiry. A daily sweep matches `in progress` to open pull requests by an assignee that close the issue, adding or removing it. The sweep runs before the daily expiry check, so a claim covered by an active pull request is pinned before the check can release it. A draft idle for 21 days no longer counts, so its pin is removed and the claim then expires after 14 days with no activity on the issue. Any comment on the issue restarts that count, so an idle draft can stay assigned longer.
- A pull request that closes an open `help wanted` issue with no assignee and no `needs triage` assigns the issue to its author, under the same two issue limit as `/take`, counted again after the assignment, and not when the author's claim on it was released before: by the bot's expiry, a maintainer's `/unassign` or the author's own `/drop`, adds `claimed` and `in progress`, and says so on the issue. GitHub assigns only people who commented on the issue or have access to the repository, so a first-time contributor may still need `/take`; the bot then leaves the issue unassigned. When two pull requests claim the same issue at once, the bot backs out of an assignment it shares.
- A pull request from outside the team gets `community`, and also `unclaimed` with one comment when it closes no issue assigned to its author after that step. Label a typo or broken link fix `no issue needed`; the check then clears `unclaimed` and stops flagging it. Give the same label to a pull request that says `Part of #123` for an issue you assigned to its author: the bot counts only pull requests that close an issue, so it would flag each step and could close one that waits on you. Such a pull request does not pin the claim either. Assign an issue with several steps in the sidebar instead of through `/take`: without `claimed` it never expires. Pull requests against a branch other than `main` are not checked, here or in the daily sweep. One moved there from `main` keeps the labels it already has, so remove `unclaimed` by hand or it can still go stale.
- The daily sweep labels a `community` pull request `unclaimed` once it no longer closes an issue assigned to its author, for example after a `/drop`, and never claims the issue back for it. It clears `unclaimed`, and `stale` with it, once the pull request closes an issue assigned to its author again, so assigning the issue by hand is enough. The sweep does this before it looks for stale pull requests.
- A `community` pull request labelled `unclaimed` or `waiting for author` and idle for 14 days gets `stale`, and closes 7 days later. Drafts and pull requests waiting on a maintainer are never closed this way.
- Close pull requests opened in bulk or by an unattended agent.

## Releases

Release Please opens the release pull request, and merging it ships the release. Container images are built only from a published release, never from `main`. If the pipeline wedges, follow `docs/operations/release-recovery.mdx`. To correct a changelog line after a merge, add a `BEGIN_COMMIT_OVERRIDE` block to the merged pull request description, as the Release Please README describes. A What's New entry for a version newer than the running one stays hidden until that release; to correct a published entry, edit it in a new pull request.

## Before a release

Three passes run before the release pull request is merged:

1. **Full code review.** Run the same review a pull request gets, the `agent-skills` review and `/open-code-review:review`, over everything merged since the last tag.
2. **Regression testing with manual QA.** Use the product as a real user across every area, on a disposable stack, with the `dogfood` and `playwright-cli` skills. File each verified failure as an issue and fix it before the release ships. Each fix goes through the pull request flow in CONTRIBUTING.md, reviews included, and the regression pass runs again over the areas the fixes touched.
3. **L benchmark.** Run all three passes of the [scale benchmark](#scale-benchmark) at size L and compare it with the previous release.

Dependabot monitors the application Dockerfiles. It does not monitor the PostgreSQL and Redis base images in the Compose files, nor the `overrides` block in `pnpm-workspace.yaml`, so review those manually before each release. Patch and minor updates from Dependabot merge on their own once the required checks pass, through `.github/workflows/dependabot-auto-merge.yml`. Major updates arrive in their own pull request and wait for a person.

## Scale benchmark

The scale benchmark seeds a synthetic, production-like dataset at size S, M or L and times the product against it: every read route the web app calls, first with stale and then with fresh planner statistics, the daily jobs, the key pages in a browser and one fault case where the database stops answering. Route and job budgets live in `apps/api/test/bench/budgets/budgets.json`; page times are reported, not budgeted.

M runs every Wednesday in the Benchmark workflow, and S runs on a pull request that changes the benchmark itself. Run L by hand before each release, next to the regression pass. The older orchestration bench in `apps/api/test/load` still runs at S on every pull request.

One command starts the bench stack, migrates, seeds with stale statistics and times every route:

```bash
BENCH_SIZE=M pnpm bench
```

Then, on the same database, run the job pass and the browser pass:

```bash
BENCH_SIZE=M pnpm --filter api run bench:jobs
```

```bash
BENCH_SIZE=M pnpm --filter web run bench:web
```

At M and L the dataset also holds a portfolio workspace, twelve apps on both stores with a full history. The job pass runs its Action Center step while one small request at a time goes out, each 500 ms after the last answer, and fails when a request fails or answers more than a second after it was due. `bench:jobs` runs with a 640 MB heap limit, the default the Compose files give the API, so a step that needs more memory ends the run; the table shows the highest heap reading taken after a request.

L needs about 50 GB free in the Docker data volume and takes a long while to seed. Before a release, run all three commands above with `BENCH_SIZE=L`: the route, job and browser passes. Set `BENCH_COMPARE` on the route pass to the previous release's L result file to see which plans changed. Statement counts above M's are printed as notes to read, not failures.

Each pass prints a table and writes its results under `apps/api/test/bench/out/` and `apps/web/bench-results/`. A breach line names the case and what it broke: a p50 time or a statement count over its budget, an answer outside 2xx, the ten second ceiling, or a missing budget. Fix a breach, or recalibrate the budget with `BENCH_CALIBRATE=1`, in the same pull request, and say why in its description.

The benchmark seeds only a database whose name ends in `_bench`, never sends a request to a store, and holds nothing from a real instance in its dataset or its budgets.

| Variable            | What it does                                                                     |
| ------------------- | -------------------------------------------------------------------------------- |
| `BENCH_SIZE`        | Dataset size: `S` (default), `M` or `L`                                          |
| `BENCH_STATS`       | Seed with `stale` (default) or `fresh` planner statistics                        |
| `BENCH_SEED`        | Seed for the dataset generator, a 32 bit integer                                 |
| `BENCH_RUNS`        | Timed runs per route case, overriding the size default                           |
| `BENCH_CALIBRATE`   | `1` writes budgets from this run instead of checking them                        |
| `BENCH_TIME_FACTOR` | Multiplies every time budget, for a slower machine                               |
| `BENCH_COMPARE`     | An earlier fresh run's result file to diff query plans against                   |
| `BENCH_PLANS`       | `0` skips the query plan pass                                                    |
| `BENCH_PLAN_MS`     | Slowest statement time, in milliseconds, whose plan is logged (default 100)      |
| `BENCH_CHECKS`      | Keyword checks the job pass runs                                                 |
| `BENCH_PASSWORD`    | Password of the seeded personas                                                  |
| `BENCH_FORCE`       | `1` seeds even when the disk looks too small                                     |
| `BENCH_API_PORT`    | Port `bench:serve` listens on (default 4400); the browser pass always calls 4400 |

## Download estimates

The model, its constants and the market size factors live in `@asobeast/shared`, and `pnpm docs:estimates` writes `docs/concepts/download-estimates.mdx` whole. Never edit that page by hand.

To capture the market size factors again, download the sources into a folder outside the repository, with no space in its path:

- The World Bank answers for `SP.POP.TOTL` and `IT.NET.USER.ZS`, from `https://api.worldbank.org/v2/country/all/indicator/<series>?format=json&mrnev=1&per_page=400`.
- Twelve months of StatCounter's mobile operating system share by country, from `https://gs.statcounter.com/download/os-country/?year=<year>&month=<month>&device=mobile`, each saved as `shares/YYYY-MM.csv`.

Then run the generator from the repository root with `--share` once for each month, format its output and write the page again. `SOURCES` is that folder:

```bash
pnpm --filter @asobeast/shared build
node packages/shared/scripts/capture-market-size.mjs --option A --population "$SOURCES/population.json" --internet "$SOURCES/internet.json" $(printf -- '--share %s ' "$SOURCES"/shares/*.csv) --retrieved "$(date -u +%F)"
pnpm exec prettier --write packages/shared/src/storefronts/market-size-data.ts
pnpm --filter @asobeast/shared build && pnpm docs:estimates
```

The generator prints the largest and smallest factors of each store and the storefronts without one. Read that list before you commit: a storefront that a source leaves out gets no factor and no estimate.

To check the model against measured installs, run the check read only on a copy of the database and name the workspaces it may read. When the address already has a query, join `options` with `&`:

```bash
DATABASE_URL='<copy of the database>?options=-c%20default_transaction_read_only%3Don' pnpm --filter api estimates:check --workspace <id>
```

It prints one status for each store, with counts and shares only. Record the two statuses in `CHECKS` in `docs/scripts/capture-download-estimates.mjs` and run `pnpm docs:estimates`. The rule it judges by is `ESTIMATES_CHECK_RULE` in `@asobeast/shared`, and it does not change after a run.

## Coverage floors

`pnpm test:cov` measures coverage in `apps/api`, `apps/web`, `apps/mcp`, `packages/shared`, `packages/mcp-tools` and `packages/messages`, and fails when a package drops below its floor. `apps/mcp`, `packages/mcp-tools` and `packages/messages` report without one.

A floor is the coverage measured when it was set, minus one point, or two points for branches. Raise and lower floors as CONTRIBUTING.md says. Untested code can still merge as long as the percentage holds.

Five paths in `apps/api` carry their own thresholds because a silent bug in them is expensive: the scoring formulas, the action rules, the alert flush, the entitlement check and data retention. Jest leaves a file with its own threshold out of the global group, so those modules do not prop up the global floor.

## Continuous integration

`.github/workflows/ci.yml` runs on every pull request. The two end to end suites are sharded: the API suite runs as four `e2e shard N` jobs, each against its own database, and the browser suite as seven jobs inside Playwright's container image: five `web-e2e app-N` jobs for the `app` project, one `web-e2e states` job for the `actions` chain, which shares mock state and runs serially, and one `web-e2e webkit` job. The `e2e` and `web-e2e` jobs are gates that need every shard and fail unless each one succeeded; they are the contexts `main` requires. Every job has a `timeout-minutes` set at about twice its expected duration, and ten minutes for the jobs that finish in one or two, so a stalled step fails the job instead of holding the pull request.

To run one shard the way CI does:

| Command                                                     | Runs                                                                |
| ----------------------------------------------------------- | ------------------------------------------------------------------- |
| `pnpm --filter api test:e2e --shard=1/4`                    | the first quarter of the API suites                                 |
| `pnpm --filter web test:e2e --project=app --shard=1/5`      | the first fifth of the `app` project                                |
| `pnpm --filter web test:e2e --project=actions-double-click` | the `actions` chain                                                 |
| `pnpm --filter web test:e2e --project=webkit`               | the WebKit hydration sweep (needs `playwright install webkit` once) |

Every job that installs dependencies does it through the composite action in `.github/actions/setup`. Caches are written from `main` only and read everywhere, so the first run after a lockfile change installs from the previous store and is a minute slower. The pnpm store and every turbo artifact live in the Actions cache, and the browser jobs take their browsers and system libraries from the image, so no job installs a browser through apt; `gh api /repos/AsoBeast/asobeast/actions/cache/usage` shows the total, which stays under the 10 GB the free plan grants.

Three pins in `ci.yml` are bumped by hand, because Dependabot sees neither a container image in a workflow nor a release binary fetched by a step: the `mcr.microsoft.com/playwright:v<version>-noble` image of the browser jobs, which must match the installed `@playwright/test` (`pnpm check:playwright-image` fails `checks` when it does not, so a Dependabot bump of Playwright needs the tag edited on the same pull request), and the `RCLONE_VERSION` and `AGE_VERSION` of the backup drill, each with the SHA-256 of its release archive beside it.

## Checking the MCP endpoint of a running instance

`pnpm --filter mcp wire-check` speaks MCP to a running instance the way a client does: the official SDK client in both protocol eras, plus raw HTTP for the edge answers a client relies on (`405` with `Allow`, a `401` with a `Bearer` challenge, a JSON `404` for OAuth discovery, a lowercase `bearer` scheme, and no session id). Unit and API end-to-end suites never cross the web proxy, so only this check shows what a client receives.

It reads two environment variables and never takes the token as an argument, so the token stays out of shell history and logs:

| Variable             | Value                                                                  |
| -------------------- | ---------------------------------------------------------------------- |
| `ASOBEAST_MCP_URL`   | The full endpoint, for example `http://127.0.0.1:3001/api/backend/mcp` |
| `ASOBEAST_API_TOKEN` | A read-only `asob_` token minted for the check                         |

CI runs it against the Compose stack in `compose-smoke`. Before tagging a release, run it against a Compose build of the release candidate and against the hosted instance, then revoke the token.
