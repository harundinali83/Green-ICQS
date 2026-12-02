# GI-02 — Neon connection, ORM and environments

**GitHub issue:** [#2](https://github.com/harundinali83/Green-ICQS/issues/2) · **Labels:** database, mvp

**Area:** database · **Depends on:** #1 (GI-01)

The database is the existing **Green ICQS** Neon project (Postgres 18, `aws-ap-southeast-1`, Singapore). Confirm its neondb database is empty before the first migration.

**Goal:** the app can reach the right Neon branch in every environment, with typed queries.

**Scope**

- Use **Drizzle ORM** with the `@neondatabase/serverless` driver (proposed: typed schema in TypeScript, SQL migrations in the repo, works in Vercel serverless functions).
- `src/db/client.ts` exports one `db` instance, read from `DATABASE_URL`.
- Neon branches: `main` for production, `dev` for local work, and one branch per Vercel preview through the Neon–Vercel integration.
- Connection strings live only in Vercel environment variables and local `.env.local`. `.env.example` lists `DATABASE_URL` and `DEMO_NOW` with no values.
- GitHub Actions secrets `NEON_API_KEY` and `NEON_PROJECT_ID`, used by CI to create and delete temporary Neon branches (GI-03, GI-12) and to migrate production (GI-03).
- A `/api/health` route that runs `select 1` and returns the database status.

**Acceptance criteria**

- [ ] `npm run dev` with `.env.local` connects to the `dev` branch.
- [ ] Each Vercel preview uses its own Neon branch; production uses `main`.
- [ ] `/api/health` returns `ok` in preview and production.
- [ ] No connection string appears in the repo or CI logs.
- [ ] `src/domain` still has no import from `src/db` (lint from GI-01).

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
