# GI-25 — Mark resolved dialog

**GitHub issue:** [#25](https://github.com/harundinali83/Green-ICQS/issues/25) · **Labels:** frontend, mvp

**Area:** frontend · **Depends on:** #14 (GI-14), #24 (GI-24)

**Design:** [Screen mockups in mockup/](https://github.com/harundinali83/Green-ICQS/tree/main/mockup)

**Route:** dialog on `/work-orders/[id]` · **Mockup:** [mockup/resolve-work-order.html](https://github.com/harundinali83/Green-ICQS/blob/main/mockup/resolve-work-order.html)

**Scope:** what was done; resolved on; root cause; verification check (back within 10% of baseline over the last 6 hours, filled from `verifyRecovery()`); recorded savings with "How this is calculated"; Cancel and Mark resolved.

**Acceptance criteria**

- [ ] If verification fails, the dialog says so and asks for confirmation before resolving.
- [ ] The savings shown equal what is stored after resolving.
- [ ] After resolving, the order appears in the report's resolved actions with its stored savings. (Was: 'the report shows the order as "New"'. Orders have no "New" status, so this was reworded on 4 Dec 2026.)

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
