# GI-31 — Reload the seed when the seed files change

**GitHub issue:** [#62](https://github.com/harundinali83/Green-ICQS/issues/62) · **Labels:** database, mvp

**Area:** database · **Depends on:** #11 (GI-11), #29 (GI-29)

**Goal:** when a pull request changes the seed files in `data/`, the next Vercel deploy reloads them, so the live demo never shows figures the repository has already replaced.

**Why:** `vercel-build` runs `db:seed -- --if-empty`, which loads the seed only into an empty branch. After GI-29 changed the tariffs and emission factor in `data/work-orders.json`, production `main` kept the old savings (RM 0.51/kWh, RM 2.80/m³, 0.76 kgCO₂e/kWh) until `npm run db:seed` was run by hand.

**Scope**

- A `seed_state` table (one row: the seed fingerprint and when it was loaded), added with a Drizzle migration.
- `loadSeed()` computes a SHA-256 fingerprint of the seed files (every file in `SEED_FILES`, in order) and writes it in the same transaction as the load.
- A new `--if-changed` flag for `npm run db:seed`: load when the branch is empty or its stored fingerprint differs from the files; otherwise log that nothing changed. Like `--if-empty`, it is allowed on production.
- `vercel-build` uses `--if-changed` in place of `--if-empty`.
- Work orders created in the app are still left alone. Seeded work orders are upserted, so a seeded order changed during a demo returns to its seeded state only on a deploy that changed the seed files.
- Update ARCHITECTURE.md section 8.2 and the header comment of `scripts/load-seed.ts`.

**Acceptance criteria**

- [ ] On a branch seeded with the current files, `npm run db:seed -- --if-changed` loads nothing and says so.
- [ ] After a seed file changes, `--if-changed` reloads it and stores the new fingerprint.
- [ ] On an empty branch, `--if-changed` loads the full seed (same counts as GI-11).
- [ ] Work orders created in the app survive an `--if-changed` reload.
- [ ] Production still refuses `db:seed` without `--if-empty`, `--if-changed` or `--force`.
- [ ] Vitest covers the fingerprint (stable for the same files, different when any file changes) and the `--if-changed` decision; the `db` CI job covers the reload against a Neon branch.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
