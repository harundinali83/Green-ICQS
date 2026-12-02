# GI-24 — Work order detail screen

**GitHub issue:** [#24](https://github.com/harundinali83/Green-ICQS/issues/24) · **Labels:** frontend, mvp

**Area:** frontend · **Depends on:** #14 (GI-14), #16 (GI-16)

**Design:** [Screen mockups in mockup/](https://github.com/harundinali83/Green-ICQS/tree/main/mockup)

**Route:** `/work-orders/[id]` · **Mockup:** [mockup/work-order.html](https://github.com/harundinali83/Green-ICQS/blob/main/mockup/work-order.html)

**Scope:** header with severity, status, title, complex, equipment, team and due date; "Move back to Open" and "Mark resolved" actions; status timeline; recommended steps checklist with progress, time and note per step; notes and activity feed with add-note form; details panel; linked anomaly; "Savings when resolved" preview.

**Acceptance criteria**

- [ ] Actions shown depend on status and role (Open shows "Start work").
- [ ] Ticking a step or adding a note updates the page without a full reload.
- [ ] A resolved order shows recorded savings and no edit controls.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
