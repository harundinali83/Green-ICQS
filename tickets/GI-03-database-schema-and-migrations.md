# GI-03 — Database schema and migrations

**GitHub issue:** [#3](https://github.com/harundinali83/Green-ICQS/issues/3) · **Labels:** database, mvp

**Area:** database · **Depends on:** #2 (GI-02), #4 (GI-04)

**Goal:** the tables for the copilot, created by versioned migrations.

**Scope:** a Drizzle schema in `src/db/schema.ts` that matches the zod types from GI-04, and the first migration in `drizzle/`.

| Table | Key columns | Notes |
| --- | --- | --- |
| `portfolio` | `complex_count`, `annual_spend_rm` | One row: 19 complexes, RM 26.87M |
| `complexes` | `id` text PK, `name`, `short_name`, `state`, `floor_area_m2`, `annual_utility_spend_rm` | 3 pilot rows: BSI Johor, KSAB, BKH |
| `meters` | `id` text PK, `complex_id` FK, `name`, `location`, `utility`, `system`, `unit` | e.g. AHU-3, Zone A (generic zones, no real layouts); `utility` and `unit` as enums |
| `readings` | `meter_id` FK, `ts` timestamptz, `value` numeric | PK (`meter_id`, `ts`); about 8 weeks of hourly rows per meter |
| `teams` | `id` PK, `name` | Mechanical team A and B, BMS contractor, Plumbing contractor |
| `work_orders` | `id` uuid PK, `number` serial (WO-031), `anomaly_id`, `anomaly_label` (A-101), `complex_id` FK, `meter_id` FK, `title`, `severity`, `status`, `assignee_team_id` FK, `due_date`, `raised_by_role`, `created_at`, `started_at`, `resolved_at`, `updated_at` | `status` enum Open, InProgress, Resolved; one active order per `anomaly_id` |
| `work_order_resolutions` | `work_order_id` PK FK, `summary`, `resolved_on`, `root_cause`, `verified`, `avoided_kwh`, `avoided_m3`, `saved_rm`, `avoided_kgco2e`, `assumptions` jsonb | Savings stored at resolve time |
| `work_order_steps` | `id` PK, `work_order_id` FK, `position`, `text`, `done_at`, `done_by_role`, `note` | The checklist |
| `work_order_notes` | `id` PK, `work_order_id` FK, `author`, `text`, `created_at` | Notes in the activity feed |
| `work_order_events` | `id` PK, `work_order_id` FK, `from_status`, `to_status`, `actor_role`, `at` | Status changes in the activity feed |

- Anomaly ids are deterministic (rule id + meter id + start time), so a work order still points at the same anomaly after the rules re-run.
- Indexes on `readings (meter_id, ts)`, `work_orders (status)` and `work_orders (complex_id)`.
- Scripts: `db:generate`, `db:migrate`, and a CI step that applies migrations to a throwaway Neon branch.
- Vercel's `vercel-build` script runs `db:migrate` before `next build`, so each deploy migrates its own Neon branch (production: `main`) and a failed migration stops the deploy. (Changed from a `migrate.yml` workflow during the build, to avoid needing Vercel Deployment Checks.)

**Acceptance criteria**

- [ ] `npm run db:migrate` creates all ten tables on an empty branch and can be run again with no changes.
- [ ] A unit test checks that the Drizzle row types and the zod types agree for `Complex`, `Meter`, `Reading` and `WorkOrder`.
- [ ] Inserting a second open work order for the same `anomaly_id` fails.
- [ ] Deleting a complex with meters fails (foreign keys enforced).
- [ ] Migrations run on the production `main` branch only from CI after merge, never from a laptop.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
