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
| `npm run db:seed` | Validates `data/*.json` and loads the seed into `DATABASE_URL` in one transaction (GI-11). Safe to run again. `-- --if-empty` loads only into a branch with no data; on production it refuses without `--if-empty` or `--force` |
| `npm run test:db` | Database tests against `DATABASE_URL`. The constraint tests roll back; the seed tests commit, loading the seed and running Reset demo, so the branch ends in the seeded state with only the five seeded work orders |

Vercel migrates and seeds the database during each deploy: its build runs `npm run vercel-build` (`db:migrate`, then `db:seed -- --if-empty`, then `next build`) with that deploy's `DATABASE_URL`. So a preview migrates its own preview branch, and production migrates `main`. If a migration fails, the build fails and the new version is not deployed. Production `main` is migrated and seeded only this way, never from a laptop.

The seed step loads only into a branch that has no data yet. The first deploy seeds an empty `main`; a preview branch copied from a seeded `main` already has the data and is left alone, so later pushes keep reviewers' changes.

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
| `src/domain` | Pure TypeScript: types, schemas, baseline, rules, savings, work orders |
| `data/` | Synthetic seed data |
| `scripts/` | Seed generator and other scripts |
| `tests/` | Vitest tests (`tests/domain`, `tests/data`, `tests/db`); `tests/integration` needs a Neon branch (`npm run test:db`) |
| `drizzle/` | SQL migrations generated from `src/db/schema.ts` |
| `mockup/` | Static HTML screen mockups, deployed as a separate Vercel project |

## CI and deployment

- `.github/workflows/ci.yml` runs install, type check, lint, test and build on every pull request and on `main`. Its `db` job checks that `drizzle/` matches the schema, then (once the `NEON_API_KEY` secret is set) applies the migrations twice to a throwaway Neon branch, runs `npm run test:db` there, and deletes the branch.
- Vercel runs `npm run vercel-build` for every deploy, which applies migrations to that deploy's Neon branch before building.
- `.github/workflows/cleanup-preview-branches.yml` deletes a pull request's Neon preview branch (`preview/<git branch>`) when the pull request is closed, so the project stays under Neon's branch limit. Run it by hand (Actions → cleanup-preview-branches → Run workflow) to delete every `preview/…` branch whose pull request is no longer open. It uses the same `NEON_API_KEY` and `NEON_PROJECT_ID` secrets and does nothing without them.
- `main` is protected: changes go through a pull request, and `ci` must pass.
- Vercel deploys the Next.js app from the repository root, with a preview URL for every pull request.
- The mockups deploy from a second Vercel project whose root directory is `mockup/`. The app build does not read `mockup/vercel.json`.
