# GI-09 — Work-order state machine

**GitHub issue:** [#9](https://github.com/harundinali83/Green-ICQS/issues/9) · **Labels:** mvp, domain

**Area:** domain · **Depends on:** #4 (GI-04), #6 (GI-06)

**Goal:** the status rules behind the work-order detail screen.

**Scope:** `buildWorkOrder(anomaly, input)` copies title, severity, complex, meter and playbook steps; `assertTransition()` allows Open → InProgress, InProgress → Open, InProgress → Resolved only; `canResolve()` needs a summary, root cause and resolved date; `verifyRecovery()` checks use is back within 10% of baseline over the last 6 hours.

**Acceptance criteria**

- [ ] Every transition not in the diagram is rejected, including Open → Resolved.
- [ ] A resolved order cannot change status again.
- [ ] `verifyRecovery()` passes and fails on test series.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
