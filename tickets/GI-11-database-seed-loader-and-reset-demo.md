# GI-11 — Database seed loader and Reset demo

**GitHub issue:** [#11](https://github.com/harundinali83/Green-ICQS/issues/11) · **Labels:** database, mvp

**Area:** database · **Depends on:** #3 (GI-03), #10 (GI-10)

**Goal:** one command puts the seeded demo state into any Neon branch, and the demo can be reset before each presentation.

**Scope**

- `scripts/load-seed.ts` validates `data/*.json` with the zod schemas (GI-04), then upserts portfolio, complexes, meters, readings, teams and the seeded work orders (WO-022, WO-025, WO-027, WO-029, WO-030) with their steps, notes, events and resolutions, in one transaction.
- The work-order number sequence is set so the next order created is WO-031.
- `resetDemo()` in `src/db/reset.ts` deletes all work-order data and reloads the seed.
- Preview branches are seeded automatically after migrations.

**Acceptance criteria**

- [ ] `npm run db:seed` on an empty branch loads 3 complexes and all their meters and readings.
- [ ] Running it twice leaves the same row counts (idempotent).
- [ ] A seed file that fails zod validation stops the load and writes nothing.
- [ ] `resetDemo()` leaves only the 5 seeded work orders and the full seed, in under 10 seconds.
- [ ] Each new Vercel preview opens with seeded data.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
