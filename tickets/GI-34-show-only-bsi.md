# GI-34 — Show only Bangunan Sultan Iskandar

**GitHub issue:** [#69](https://github.com/harundinali83/Green-ICQS/issues/69) · **Labels:** mvp, database, domain, frontend

**Area:** full stack · **Depends on:** GI-10, GI-11, GI-19, GI-20, GI-23, GI-26, GI-27, GI-31, GI-33

**Goal:** every screen, alert, work order and demo record is about the pilot site, Bangunan Sultan Iskandar (BSI). KSAB and BKH count only inside the 19-complex totals.

**Why:** the owner wants one pilot site. GI-33 did this for `/energy` only.

**Scope**

- **Seed.** `scripts/generate-seed.ts` and `data/`: remove KSAB and BKH from complexes, meters, readings, labels and work orders. Delete `readings/ksab.json` and `readings/bkh.json`; update `seed-schemas.ts` and `parseSeed`. The portfolio row (19 complexes, RM 26.87M) stays.
- **Move the demo records to BSI** (owner approved, 1 Jan 2027):
  - A-103 water surge and its order WO-030 → BSI Water main, which takes KSAB's water profile (night 4.5, day 8.77 m³/h) and drops its `recentShift`, so A-103 stays 3.8× and critical.
  - A-104 baseload creep and its order WO-029 → BSI Chiller plant. The title becomes "Investigate Chiller plant baseload creep". Retune the creep to keep +14%.
  - A-105 cold-chain creep → a new synthetic BSI meter, "Cold-chain store" (Zone B, BKH profile, about 40 kWh/h).
  - WO-022 (resolved, water leak) → BSI Water main.
  - WO-025 (resolved, AHU-1 filters) → a new synthetic BSI meter, "AHU-1" (Zone A, BKH profile, about 60 kWh/h).
  - Lower "Other building loads" so BSI's average normal load stays about the same.
  - Labels, order numbers and stored savings do not change, so the report still goes from RM 14,394 to RM 39,455 in the demo.
  - Record BSI's new deviation figures in the tests and `data/README.md`. Correct A-103 there from High to Critical, as in the generator and WO-030.
- **Live database.** The seed load only upserts today, so removed complexes would stay in Neon and on screen. In one transaction, the load now:
  1. refuses to run if the seed has no complexes or no meters;
  2. upserts the reference data;
  3. deletes the five seeded orders by id (their steps, notes, events and resolutions go with them);
  4. inserts the seeded orders again, except a seeded active (Open or In progress) order whose anomaly already has an active order, which can only be one created in the app (`work_orders_one_active_per_anomaly` would otherwise reject the load);
  5. deletes, in this order, the remaining work orders at removed complexes or meters, then their readings, the meters and the complexes.

  Other orders created in the app at BSI are kept. The number sequence may move back after pruning.
- **Rules config.** Remove the `ksab` and `bkh` off-hours windows.
- **Overview.** Say "Bangunan Sultan Iskandar" instead of "pilot complexes"; the share bar shows BSI against the other 18 complexes.
- **Complex page and work orders list.** With one complex, hide the complex switcher and filter, and ignore the `complex` query, so old filter links still list orders.
- **Report.** Name BSI in the subtitle; coverage becomes 1 of 19 complexes, 56.6% of spend; remove "Savings by complex".
- **Other wording.** "Annual utility spend (pilot)", "Complexes by utility burden" and its caption, and "across the pilot complexes" on the work orders list. The screens now differ from `mockup/*.html` on purpose.
- **Tests and docs.** Unit, component, repository, server, integration and e2e tests (`e2e/support.ts` drops the KSAB and BKH pages); README demo script; `data/README.md`; `tickets/README.md`; ARCHITECTURE.md; BRIEF.md; the seed loader's header comments.

**Out of scope:** `/energy` and `monthly-electricity.json` (GI-33), new rules, new factors, `mockup/`, removing the multi-complex data model.

**Release note:** `vercel-build` loads the seed before `next build`, so the old deployment runs on the new data until the build finishes. Do not roll production back to a deployment from before GI-34.

**Acceptance criteria**

- [ ] No screen names KSAB, Sultan Abu Bakar, BKH or Bukit Kayu Hitam, and `/complexes/ksab` and `/complexes/bkh` show the "Page not found" screen.
- [ ] The rules find exactly A-101 to A-105, all at BSI, with severities critical, medium, critical, medium and low.
- [ ] An integration test inserts a legacy complex, meter, readings, an app-created order there and a seeded order still on its old meter, then loads the seed. Only BSI's complex, meters, readings and work orders remain.
- [ ] Loading the seed twice leaves the same rows, and other app-created orders at BSI survive. Integration tests in `tests/integration/seed.test.ts` show that an app-created active order on the same anomaly as a seeded active order is kept, the seeded one is skipped and the load succeeds, and that notes added to a seeded order are gone after a load.
- [ ] The report shows RM 14,394 after Reset demo and RM 39,455 after WO-031 is resolved.
- [ ] The overview shows RM 15.20M of RM 26.87M; the report shows 1 of 19 complexes and 56.6% of spend.
- [ ] No control offers a choice of only one complex, and `/work-orders?complex=ksab` still lists the orders.
- [ ] `npm run seed:generate` writes identical files when run twice.
- [ ] The e2e demo, accessibility and 390 px checks pass.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
