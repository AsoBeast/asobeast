# Contributing to AsoBeast

Thank you for helping improve AsoBeast. The project is a self-hosted App Store Optimization toolkit built as a TypeScript monorepo.

## Prerequisites

- Node.js 24.9 or newer
- pnpm 12
- Docker with Docker Compose for PostgreSQL and Redis

## Local setup

```bash
git clone https://github.com/AsoBeast/asobeast.git
cd asobeast
pnpm install
pnpm env:dev
```

If `pnpm install` stops with `ERR_PNPM_IGNORED_BUILDS`, a dependency that runs an install script has entered the tree and nothing has decided about it yet. pnpm names it and writes a placeholder into the `allowBuilds` map in `pnpm-workspace.yaml`. Replace the placeholder with `true` only when the package needs its script to work. `@prisma/engines` does: its script fetches the schema engine that `prisma migrate` runs on. Everything else the workspace pulls ships a usable prebuilt binary and is set to `false`.

`pnpm env:dev` writes `.env`, `apps/api/.env` and `apps/web/.env` from the committed examples and generates the `POSTGRES_PASSWORD` and `AUTH_SECRET` values those examples deliberately leave empty. It keeps any file that already exists, so re-running it never overwrites your own values. The secrets it generates are for development only; never reuse them in a deployed instance.

```bash
docker compose -f docker-compose.dev.yml up -d
pnpm --filter api db:migrate
pnpm dev
```

## Verification commands

| Command                            | Purpose                                 |
| ---------------------------------- | --------------------------------------- |
| `pnpm lint`                        | Run lint checks across the monorepo     |
| `pnpm test`                        | Run unit tests across the monorepo      |
| `pnpm build`                       | Build every package and application     |
| `pnpm --filter api test:e2e`       | Run the API end-to-end suite            |
| `pnpm --filter api test:isolation` | Run the tenancy isolation suite         |
| `pnpm --filter web test:e2e`       | Run the browser end-to-end suite        |
| `pnpm test:cov`                    | Run unit tests with coverage floors     |
| `pnpm format:check`                | Check formatting without changing files |
| `pnpm --filter mcp wire-check`     | Check a running instance's MCP endpoint |
| `pnpm check:playwright-image`      | Match the browser image to Playwright   |

### Checking the MCP endpoint of a running instance

`pnpm --filter mcp wire-check` speaks MCP to a running instance the way a client does: the official SDK client in both protocol eras, plus raw HTTP for the edge answers a client relies on (`405` with `Allow`, a `401` with a `Bearer` challenge, a JSON `404` for OAuth discovery, a lowercase `bearer` scheme, and no session id). Unit and API end-to-end suites never cross the web proxy, so this is the check that proves what a client actually receives.

It reads two environment variables and never takes the token as an argument, so the token stays out of shell history and logs:

| Variable             | Value                                                                  |
| -------------------- | ---------------------------------------------------------------------- |
| `ASOBEAST_MCP_URL`   | The full endpoint, for example `http://127.0.0.1:3001/api/backend/mcp` |
| `ASOBEAST_API_TOKEN` | A read-only `asob_` token minted for the check                         |

CI runs it against the Compose stack in `compose-smoke`. Before tagging a release, run it against a Compose build of the release candidate and against the hosted instance, then revoke the token.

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

## Cloud sessions

Work can also run in a Claude Code cloud session, on an Anthropic-managed VM rather than your machine, which is how a task gets picked up from a phone. The repository carries what that needs: `scripts/cloud/setup.sh` to paste into the environment's setup script field, and a SessionStart hook in `.claude/settings.json` that runs `scripts/cloud/session-start.sh` to start the Compose services, install dependencies and apply migrations. The hook does nothing outside a cloud session, so a local checkout is unaffected. See the cloud sessions section of `AGENTS.md` for what runs there and what does not.

Open work for a session with the **Agent task** issue template. It asks for the outcome, the starting point and the command that verifies the result, which is what an unattended run needs and cannot ask for.

## Contribution rules

- Use Conventional Commits in the form `type(scope): subject` so release automation can classify each change. The pull request title takes the same form: pull requests are squash merged, so the title becomes the commit subject on `main` and `.github/workflows/pr-title.yml` lints it with the commitlint rules. The allowed types are `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `build`, `ci`, `perf`, and `revert`. The allowed scopes are `repo`, `api`, `web`, `mcp`, `shared`, `docker`, `ci`, `docs`, `deps`, `deps-dev`, `db`, `providers`, `apps`, `keywords`, `rankings`, `scoring`, `competitors`, `analytics`, `jobs`, `audit`, `metadata`, `changes`, `alerts`, `auth`, and `actions`. Use `docs` for the Mintlify documentation site in `/docs` and `repo` for repository-level documentation such as this file and the README.
- Use a conventional branch prefix followed by a kebab-case slug: `feat/`, `fix/`, `refactor/`, `test/`, `docs/`, `chore/`, `ci/`, `build/`, or `perf/`. Predictable names make branch intent visible before review.
- Do not write comments in code. Prefer clear names, small functions, and extracted abstractions that make the implementation explain itself.
- Keep TypeScript strict and do not use `any` outside the provider boundary. Untyped scraper payloads may enter under `apps/api/src/store-providers/` only and must be mapped to typed structures immediately.
- Put request and response contracts in `@asobeast/shared`. Prisma-generated types must never leave `apps/api`, which keeps consumers independent of the database implementation.
- Route every store request through `StoreProvider`. This isolates parser failures and keeps rate limiting consistent.
- Never make store network calls in tests. Mock providers in unit and end-to-end suites so tests remain deterministic and respectful of store limits.

### Regression tests for fixes

Every fix must include a test that fails before the correction and passes afterward. Write it from the reported symptom rather than the suspected cause, confirm that it fails for the reported reason, make the smallest correction, and run the complete relevant suite. Keep the test beside the behaviour it protects: a unit spec for logic, an API end-to-end spec for a contract or guard, or a Playwright spec for a user-visible flow.

### Coverage floors

`pnpm test:cov` measures coverage in `apps/api`, `apps/web`, `apps/mcp`, `packages/shared`, `packages/mcp-tools` and `packages/messages`, and fails when it drops below the floor a package configures; `apps/mcp`, `packages/mcp-tools` and `packages/messages` report without a floor. Treat those numbers as a ratchet rather than a target.

- A floor is the coverage that was measured when it was set, minus a point of tolerance, and two points for branches. It is not an aspiration, and writing tests to reach a round number is not the goal.
- Raising a floor belongs in the pull request that raised the coverage. Do it in the same change, or the next contributor inherits the old number and the gain is given back.
- Lowering a floor requires a written justification in the pull request body. Deleting well-covered code is a legitimate reason. Tests being awkward to write is not.
- Untested code is not blocked from merging as long as the percentage holds. The floor prevents erosion; it does not mandate coverage of every line.
- Five paths in `apps/api` carry their own thresholds because a silent bug in them is expensive: the scoring formulas, the action rules, the alert flush, the entitlement check and data retention. Jest excludes a file with its own threshold from the global group, so the global floor covers everything else and is not subsidized by those modules.

## Review and QA before merge

A pull request is ready for review only after three passes, run in this order once the implementation and its tests are finished. They are written for Claude Code, which is how most of this repository is built. A contributor using other tools runs the equivalent and says so under **How it was checked**.

1. **Agent code review.** After everything is done, run the code review skills from the `agent-skills` plugin (`agent-skills:review` and `agent-skills:code-review-and-quality`) over the branch. Make sure everything is correct, every edge case is handled, there are no errors or bugs, and the code quality is very good. Fix what it finds and run it again until it finds nothing new.
2. **OpenCodeReview against `main`.** After all changes are in, run `/open-code-review:review` and ask it to review this pull request against `main`. Run it again after any fix it leads to.
3. **Manual QA by a subagent.** Have a subagent on Sonnet 5.5 test the functionality the plan or issue describes, and every edge case of it, on a running stack. Driving the browser with `agent-browser` costs far fewer tokens than screenshots and is preferred. When the change is visible, keep one screenshot of the main state for the description. Either way, summarize what was tested, what failed and what was not run under **How it was checked**.

A fix made in any pass sends the work back through the reviews, so both code reviews run once more after the last fix and the final review covers the final diff.

## Documentation

The public documentation site lives in `/docs` and is built with Mintlify. It is not a pnpm workspace member and has no build step in this repository.

```bash
pnpm docs:dev     # local preview
pnpm docs:check   # mint validate, broken-links and a11y
pnpm docs:prose   # vale, install it with: brew install vale
pnpm docs:format  # Mintlify's canonical MDX formatter
```

Content rules: every page needs a `title` and a `description`, headings use sentence case, prose uses no dash punctuation, and every code block declares a language. Prettier does not format `docs/**/*.mdx`, so use `pnpm docs:format` instead.

Two changes travel with their code. A change that adds or alters an environment variable also updates `docs/configuration/reference.mdx` in the same commit. A change to a controller, a DTO or a response shape re-runs `pnpm docs:openapi`.

## Fixing a broken parser

A remote store layout change should be contained to one file under `apps/api/src/store-providers/`. Raw scraper payloads are retained in `raw` JSON columns, so reproduce the failure against stored real data, correct the mapping, and ship the fix with a unit test built from a recorded payload. Do not broaden the fix into unrelated provider or product work.

## Licensing of contributions

AsoBeast is licensed under [AGPL-3.0-only](LICENSE), declared as `AGPL-3.0-only` in every package manifest so that automated scanners read the same answer the repository gives.

The licence grants no rights in the AsoBeast name and logo; [TRADEMARKS.md](TRADEMARKS.md) says how they may be used.

**There is no contributor licence agreement, and there will not be one.** Opening a pull request licenses your contribution under AGPL-3.0-only, and nothing more is asked of you. No copyright is assigned, and no separate signature is collected.

This is a deliberate choice with a real cost, so the cost is written down rather than discovered later:

- The project cannot be relicensed, because no single party owns the whole copyright.
- A commercial exception cannot be offered to a customer whose legal team objects to the AGPL, for the same reason.
- Any hosted service built on this code, by the maintainers or by anyone else, is bound by the same network-service clause.

The last point is the reason for the choice. The clause that protects contributors from a closed fork of their work is the same clause that binds the maintainers, and a contributor agreement that exempted one party from it would make the licence a formality. Keeping every party under the same terms is what makes the licence mean something.

The hosted service is therefore charged for hosting, never for features. Self-hosted installations receive every feature the hosted service has.

## Roadmap and compatibility

The compatibility promise of the current major version is the thing to check before you start: the HTTP contract, the `@asobeast/shared` contract types and the MCP tool surface stay compatible throughout a major version. Adding an endpoint, an optional field, a tool or a value of a response enum is fine, and a client skips a value it does not know. Removing or renaming anything on those three surfaces, or narrowing what a request accepts or a response guarantees, needs the next major version and will not be merged into the current one. Environment variables, the database schema and internal modules sit outside the promise, and schema changes always ship as forward Prisma migrations.

Open a feature request issue before a large `feat` so the design is agreed before you write it. An idea that still needs shaping starts in [Ideas](https://github.com/AsoBeast/asobeast/discussions/categories/ideas), and a question about how the code works goes to [Q&A](https://github.com/AsoBeast/asobeast/discussions/categories/q-a).

Use one branch and one pull request per change, with each commit a single logical step. Pull requests are squash merged: the title becomes the commit subject on `main` and the description becomes its body, so keep the description free of paragraphs that begin with a commit type unless they are meant as extra changelog lines.

### Writing the description

The description is read by a person deciding whether the change is right, and it stays in `git log` as the squash commit body. Keep it to one screen, about 250 words outside `<details>` blocks, and follow `.github/PULL_REQUEST_TEMPLATE.md`:

- **What changes** comes first, in one to three sentences about what a person can now do or no longer runs into. How it works belongs in the code, `AGENTS.md` or `/docs`.
- **Screenshot**: every change a person can see in the web app carries at least one image of the main state, and a fix shows before and after. Reference the file in the body and attach it with `gh` 2.99 or later, which uploads it and rewrites the reference:

  ```bash
  gh pr create --body-file body.md --attach './after.png#Discovered tab in the light theme'
  gh pr edit 123 --attach './after.png#Discovered tab in the light theme'
  ```

  The text after `#` is the alt text. `gh` uploads only for accounts with write access to this repository, so a pull request from a fork uploads the image against the fork instead, through the endpoint `gh` itself calls, and pastes the printed address into `![Discovered tab in the light theme](…)`. The image renders in this repository like any other attachment:

  ```bash
  FORK=your-name/asobeast
  FORK_ID=$(gh api "repos/$FORK" --jq .id)
  gh api --method POST -H 'Content-Type: application/octet-stream' \
    "https://uploads.github.com/user-attachments/assets?name=after.png&content_type=image/png&repository_id=$FORK_ID" \
    --input after.png --jq .url
  ```

  `FORK` is the owner and name of your fork, which an organization or a rename can make differ from your login and `asobeast`. Paste the printed address straight into the description: until a description or comment references it, it answers 404 to everyone but the uploader, so checking the link before that proves nothing. The endpoint is undocumented, so when it refuses, drag the image into the description in the browser instead. Never capture real customer data, a token or a console key.

- **Worth a look** names at most three decisions or risky spots, one line each.
- **How it was checked** says in two or three sentences what was tested by hand, where, what failed and was fixed, and what was not run. CI reports the suites, so pass counts do not belong here. A long QA table goes in a `<details>` block.

Delete the template's comments before opening the pull request.

## Versions and changelog

Release Please owns package versions and `CHANGELOG.md`. Never bump a version or edit the changelog by hand. If the release pipeline ever wedges, `docs/operations/release-recovery.mdx` records how to recover it.

A release ships when the generated release pull request is merged. Mark a breaking change with `feat!` in the pull request title or a `BREAKING CHANGE:` footer at the end of the description so Release Please includes it in the generated changelog and computes the correct version; reserve it for the three surfaces the compatibility promise covers. Only the pull request title and that footer reach the changelog, so anything an operator must read before upgrading belongs in one of those. A pull request that ships more than one notable change lists each extra `feat:` or `fix:` line as its own paragraph at the end of the description, and Release Please records each of them. Refactors, documentation, build, test and chore changes stay out of the changelog. To correct a line after the merge, add a `BEGIN_COMMIT_OVERRIDE` block to the merged pull request description as the Release Please README describes.

The app's **What's New** page reads its own notes, written for the people who use AsoBeast, from [`apps/web/src/lib/whats-new/`](apps/web/src/lib/whats-new). A pull request whose `feat` changes something a person sees adds one line there under the next version: what they can now do, in plain words, with no code, paths, variables or issue numbers. `release-notes.test.ts` refuses an entry that breaks those rules, and an entry for a version newer than the one running stays hidden until the release. To correct a published line, edit its entry in that folder in a new pull request.

### Before a release

Two passes run before the release pull request is merged:

1. **Full code review.** Run the same review a pull request gets, the `agent-skills` review and `/open-code-review:review`, over everything merged since the last tag.
2. **Regression testing with manual QA.** Use the product as a real user across every area, on a disposable stack, with the `dogfood` and `playwright-cli` skills. File each verified failure as an issue and fix it before the release ships. Each fix goes through the pull request flow above, reviews included, and the regression pass runs again over the areas the fixes touched.

### Scale benchmark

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

L needs about 50 GB free in the Docker data volume and takes a long while to seed. Run `BENCH_SIZE=L pnpm bench` with `BENCH_COMPARE` pointing at the previous release's L artifact to see which plans changed. Statement counts above M's are printed as notes to read, not failures.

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

Dependabot monitors the application Dockerfiles. It does not monitor the PostgreSQL and Redis base images in the Compose files, nor the `overrides` block in `pnpm-workspace.yaml`, so review those manually before each release. Patch and minor updates from Dependabot merge on their own once the required checks pass, through `.github/workflows/dependabot-auto-merge.yml`. Major updates arrive in their own pull request and wait for a person.

Container images are built only from a published release, never from `main`.
