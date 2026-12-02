# GI-16 — Work-order checklist and activity feed

**GitHub issue:** [#16](https://github.com/harundinali83/Green-ICQS/issues/16) · **Labels:** services, mvp

**Area:** services · **Depends on:** #14 (GI-14)

**Goal:** the steps panel and "Notes & activity" on the work-order detail screen.

**Scope**

- `toggleStep(workOrderId, stepId, {done, note})` records time, note and role; progress such as "3 of 5 done".
- `addNote(workOrderId, {author, text})`.
- `getActivity(workOrderId)`: notes and status events merged, newest first, each with author and time.
- A status timeline: created, started and resolved times with who did each.

**Acceptance criteria**

- [ ] Ticking and unticking a step updates progress and writes activity.
- [ ] Steps on a resolved order are read-only.
- [ ] The feed for seeded WO-029 shows notes and status changes in the right order.
- [ ] Empty notes are rejected.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
