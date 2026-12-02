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
| `tests/` | Vitest tests (`tests/domain`, `tests/data`) |
| `mockup/` | Static HTML screen mockups, deployed as a separate Vercel project |

## CI and deployment

- `.github/workflows/ci.yml` runs install, type check, lint, test and build on every pull request and on `main`.
- `main` is protected: changes go through a pull request, and `ci` must pass.
- Vercel deploys the Next.js app from the repository root, with a preview URL for every pull request.
- The mockups deploy from a second Vercel project whose root directory is `mockup/`. The app build does not read `mockup/vercel.json`.
