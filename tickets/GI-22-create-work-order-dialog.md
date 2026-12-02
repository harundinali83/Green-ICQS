# GI-22 — Create work order dialog

**GitHub issue:** [#22](https://github.com/harundinali83/Green-ICQS/issues/22) · **Labels:** frontend, mvp

**Area:** frontend · **Depends on:** #14 (GI-14), #21 (GI-21)

**Design:** [Screen mockups in mockup/](https://github.com/harundinali83/Green-ICQS/tree/main/mockup)

**Route:** dialog on `/anomalies/[id]` · **Mockup:** [mockup/create-work-order.html](https://github.com/harundinali83/Green-ICQS/blob/main/mockup/create-work-order.html)

**Scope:** title (prefilled); complex and severity (read-only); assign to (team list); due date; editable checklist from the playbook; optional notes; Cancel and Create.

**Acceptance criteria**

- [ ] Field errors from the server action show beside each field.
- [ ] On success the user lands on the work orders list with the toast "WO-031 created from anomaly A-101 and assigned to Mechanical team A".
- [ ] Focus is trapped in the dialog and Escape closes it.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
