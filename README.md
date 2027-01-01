# Green ICQS

Energy and water monitoring, anomaly detection and maintenance work orders for ICQS complexes. See [BRIEF.md](BRIEF.md) for the problem and [ARCHITECTURE.md](ARCHITECTURE.md) for the design. Work is tracked as GI tickets in [tickets/](tickets/README.md).

## Requirements

- Node.js 24 or later (CI uses Node 24)
- npm (comes with Node.js)

## Install

```bash
npm ci
```

Copy `.env.example` to `.env.local` and fill in the values when a ticket needs them. `.env*` files other than `.env.example` are git-ignored; never commit real values.

## Database

The app uses the **Green ICQS** Neon Postgres project (Postgres 18, `aws-ap-southeast-1`) through Drizzle ORM and the `@neondatabase/serverless` driver. `src/db/client.ts` holds the one client, which reads `DATABASE_URL`.

| Environment | Neon branch | Where `DATABASE_URL` comes from |
|---|---|---|
| Local (`npm run dev`) | `dev` | `.env.local` (git-ignored) |
| Vercel preview | one branch per preview (`preview/<git branch>`), created by the Neon–Vercel integration and deleted when its pull request closes | Set by the integration for that preview |
| Vercel production | `main` | Vercel Production environment variable |

`GET /api/health` runs `select 1` and returns `{"status":"ok","database":"ok"}` (HTTP 200), or `{"status":"error","database":"unavailable"}` (HTTP 503) without the error detail.

One-time setup (project owner):

1. **Local:** copy `.env.example` to `.env.local` and set `DATABASE_URL` to the `dev` branch's connection string (Neon console → Connect → branch `dev`).
2. **Vercel:** install the Neon integration from the Vercel Marketplace, link it to the Green ICQS Neon project, and enable a database branch for each preview deployment. Production uses the `main` branch. Check in Vercel → Settings → Environment Variables that the integration sets `DATABASE_URL` (not only `POSTGRES_URL`) for Preview and Production.
3. **GitHub Actions:** add repository secrets `NEON_API_KEY` (a Neon API key) and `NEON_PROJECT_ID` (`long-feather-24104152`). CI uses them to create and delete temporary branches for the database tests (GI-03, GI-12). Until `NEON_API_KEY` is added, the CI `db` job skips its Neon steps with a warning. To add it: Neon console → Account settings → API keys → Create, then run `gh secret set NEON_API_KEY --repo harundinali83/Green-ICQS` and paste the key when asked.

Never put a connection string in the repository, an issue, a PR or a CI log.

### Schema and migrations

The tables are defined in `src/db/schema.ts`; SQL migrations live in `drizzle/`.

| Command | What it does |
|---|---|
| `npm run db:generate` | Writes a new migration in `drizzle/` from changes to `src/db/schema.ts`. Commit it with the schema change |
| `npm run db:migrate` | Applies pending migrations to the branch in `DATABASE_URL` (locally, `dev`). Safe to run again |
| `npm run db:seed` | Validates `data/*.json` and loads the seed into `DATABASE_URL` in one transaction (GI-11). Safe to run again. It also deletes complexes and meters that are no longer in `data/`, with their readings and work orders (GI-34). `-- --if-empty` loads only into a branch with no data; `-- --if-changed` loads into an empty branch or when `data/` has changed since the branch's last load (GI-31); on production it refuses without `--if-empty`, `--if-changed` or `--force` |
| `npm run test:db` | Database tests against `DATABASE_URL`. The constraint tests roll back; the seed tests commit, loading the seed and running Reset demo, so the branch ends in the seeded state with only the five seeded work orders |

Vercel migrates and seeds the database during each deploy: its build runs `npm run vercel-build` (`db:migrate`, then `db:seed -- --if-changed`, then `next build`) with that deploy's `DATABASE_URL`. A deploy reloads the seed only when the branch is empty or its `data/` files have changed, so a PR that changes the seed updates production when it is deployed. So a preview migrates its own preview branch, and production migrates `main`. If a migration fails, the build fails and the new version is not deployed. Production `main` is migrated and seeded only this way, never from a laptop.

The seed step (`--if-changed`, GI-31) loads into a branch that has no data yet, or reloads a branch whose `data/` files differ from the fingerprint stored by its last load. The first deploy seeds an empty `main`. A preview branch copied from a seeded `main` already has the data and is left alone on later pushes, so reviewers' changes are kept, unless a push changes `data/`: then that deploy reloads the seed, and a seeded work order edited on the preview returns to its seeded state. Work orders created in the app are kept, except those at a complex or meter that is no longer in `data/` (GI-34). A branch seeded before GI-31 has no fingerprint, so its first deploy after GI-31 reloads the seed once.

**Reset demo** (`resetDemo()` in `src/db/reset.ts`) deletes every work order and reloads the five seeded ones, so the next new order is WO-031. It runs on previews and locally. On production it runs only when the Vercel Production environment variable `ALLOW_DEMO_RESET` is `true`: set it there if the demo is presented on the production URL.

## Run

```bash
npm run dev
```

Open http://localhost:3000.

## Test and check

| Command | What it does |
|---|---|
| `npm run typecheck` | Generates Next.js route types, then `tsc --noEmit` |
| `npm run lint` | ESLint, including the rule that keeps `src/domain` free of Next.js, React, file and network I/O, and `src/db` |
| `npm test` | Vitest, once (`npm run test:watch` to keep it running) |
| `npm run test:e2e` | Playwright (GI-27): the demo script below, an axe accessibility scan of every page and a phone-width check. Runs against `E2E_BASE_URL`, or `http://localhost:3000` (starting `npm run dev` if needed). **It presses Reset demo**, so run it only against a database you are happy to reset, never production |

The first time, install the browser with `npx playwright install chromium`. When a test fails, `npx playwright show-report` opens the report with screenshots and traces.

## Demo script

The defence demo, step by step. `e2e/demo.spec.ts` runs the same steps, with the same numbers and titles, on every pull request's preview, so a change that breaks the demo fails CI. Change the two together.

The figures assume the seed and the default demo clock (`DEMO_NOW` unset, 2 Dec 2026). Open `/api/health` a minute early to wake the database.

1. **Reset the demo.** Press **Reset demo** at the top right (under the ministry name on a narrow screen), then **Reset demo** in the dialog. The toast says the next new work order is WO-031.
2. **Check the report before the fix: RM 14,394.** Open **Report**: cost avoided is RM 14,394 from 3 resolved actions.
3. **Open BSI Johor from the overview.** On the overview, open **Bangunan Sultan Iskandar**.
4. **Open anomaly A-101.** In the complex's anomaly list, open **A-101** (AHU-3 overconsumption).
5. **Create work order WO-031.** Press **Create work order**, choose **Mechanical team A** under *Assign to*, keep the recommended steps, and press **Create work order**. The work orders list opens with WO-031; open it.
6. **Start work.** Press **Start work**: WO-031 is In progress.
7. **Tick every recommended step.** Tick each step; the progress bar fills.
8. **Mark WO-031 resolved: RM 25,061 saved.** Press **Mark resolved**. The dialog estimates RM 25,061. Fill in *What was done*, choose a root cause, and press **Mark resolved** (or **Resolve anyway** if the recovery check could not confirm it).
9. **Check the report after the fix: RM 39,455.** Open **Report**: cost avoided is RM 39,455, with "+RM 25,061 from WO-031 today".

## Build

```bash
npm run build
npm start
```

## Layout

| Folder | Contents |
|---|---|
| `src/app` | Routes, layouts and server actions |
| `src/components` | UI and chart components |
| `src/server` | Application services and the role helper |
| `src/data` | Repositories (data-access layer) |
| `src/db` | Database client and schema |
| `src/i18n` | English and Bahasa Malaysia: the translator, and the Malay wording in `ms/` (GI-37) |
| `src/domain` | Pure TypeScript: types, schemas, baseline, rules, savings, work orders |
| `data/` | Synthetic seed data, plus monthly electricity in `monthly-electricity.json` and average sunshine in `solar-irradiance.json` |
| `scripts/` | Seed generator and other scripts |
| `tests/` | Vitest tests (`tests/domain`, `tests/data`, `tests/db`); `tests/integration` needs a Neon branch (`npm run test:db`) |
| `drizzle/` | SQL migrations generated from `src/db/schema.ts` |
| `mockup/` | Static HTML screen mockups: the original design, kept as a record and not deployed (GI-32). GI-35 and GI-38 replaced the layout and colours |

## CI and deployment

- `.github/workflows/ci.yml` runs install, type check, lint, test and build on every pull request and on `main`. Its `db` job checks that `drizzle/` matches the schema, then (once the `NEON_API_KEY` secret is set) applies the migrations twice to a throwaway Neon branch, runs `npm run test:db` there, and deletes the branch.
- `.github/workflows/e2e.yml` (GI-27) runs on every pull request from this repository. It waits for Vercel's status ("Vercel", or "Vercel – green-icqs" if the repository ever has several Vercel projects) on the PR's head commit (failing at once, with the Vercel link, if the deploy fails, or after 20 minutes if Vercel never reports), reads the preview URL from the vercel[bot] comment, then runs `npm run test:e2e` against it. The Playwright report is uploaded as an artifact. Only one run per pull request at a time, because the demo test resets the preview's data. It is not a required check yet.
  - It needs the secret `VERCEL_AUTOMATION_BYPASS_SECRET` to get past Vercel's preview protection: create it in Vercel (Project Settings → Deployment Protection → Protection Bypass for Automation), then add the same value with `gh secret set VERCEL_AUTOMATION_BYPASS_SECRET --repo harundinali83/Green-ICQS`. Without it the job fails and says so.
- Vercel runs `npm run vercel-build` for every deploy, which applies migrations to that deploy's Neon branch before building.
- `.github/workflows/cleanup-preview-branches.yml` deletes a pull request's Neon preview branch (`preview/<git branch>`) when the pull request is closed, so the project stays under Neon's branch limit. Run it by hand (Actions → cleanup-preview-branches → Run workflow) to delete every `preview/…` branch whose pull request is no longer open. It uses the same `NEON_API_KEY` and `NEON_PROJECT_ID` secrets and does nothing without them.
- `main` is protected: changes go through a pull request, and `ci` must pass.
- Vercel deploys the Next.js app from the repository root, with a preview URL for every pull request.
- `green-icqs` is the only Vercel project (GI-32). The mockups in `mockup/` are not deployed; open the HTML files in a browser. The app build does not read `mockup/vercel.json`.
