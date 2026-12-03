# GI-14 — Work-order service and server actions

**GitHub issue:** [#14](https://github.com/harundinali83/Green-ICQS/issues/14) · **Labels:** services, mvp

**Area:** services · **Depends on:** #12 (GI-12), #13 (GI-13), #15 (GI-15)

**Goal:** create, list, move and resolve work orders from the screens.

**Scope**

- `createWorkOrder(anomalyId, {title, assigneeTeamId, dueDate, steps, notes})`: severity, complex and meter copied from the anomaly; starts Open; rejected if the anomaly already has an active order.
- `listWorkOrders({tab: all|active|resolved, complexId, severity, search})` with counts per tab and a "recently resolved" list with RM saved.
- `startWork`, `reopen` and `resolveWorkOrder(id, {summary, resolvedOn, rootCause, verified})`. Resolving runs `verifyRecovery()`, computes savings and stores them on the order so later factor changes do not rewrite history.
- `previewSavings(id)` for the "Savings when resolved" panel and the resolve dialog.
- Server Actions wrap each mutation with zod validation, role checks (GI-15) and cache revalidation.
  - Each action first calls `authorize("<actionName>")` from `src/server/auth.ts` (names in `MUTATING_ACTIONS`) and returns its `Forbidden` result unchanged; the returned role goes on the events it writes.
  - Add a test per action that the Reviewer gets `{ ok: false, error: "forbidden" }` from the real action.

**Acceptance criteria**

- [ ] Creating from A-101 gives WO-031, Open, Critical, BSI, 5 steps copied from the playbook.
- [ ] Filters and search combine; counts per tab match the list.
- [ ] Resolving WO-031 stores RM 28,152, 55,200 kWh and 42.0 tCO₂e.
- [ ] Resolving without root cause or summary returns field errors the form can show.
- [ ] Every status change writes a `work_order_events` row with the role that made it.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
