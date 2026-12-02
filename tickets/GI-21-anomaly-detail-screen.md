# GI-21 — Anomaly detail screen

**GitHub issue:** [#21](https://github.com/harundinali83/Green-ICQS/issues/21) · **Labels:** frontend, mvp

**Area:** frontend · **Depends on:** #13 (GI-13), #18 (GI-18)

**Design:** [Screen mockups in mockup/](https://github.com/harundinali83/Green-ICQS/tree/main/mockup)

**Route:** `/anomalies/[id]` · **Mockup:** [mockup/anomaly.html](https://github.com/harundinali83/Green-ICQS/blob/main/mockup/anomaly.html)

**Scope:** severity and work-order status line; title and detection summary; observed vs expected chart with excess area and onset marker; 4 tiles (observed average, excess energy, excess cost, excess emissions); "Why it was flagged", "Likely cause" and "Recommended steps" panels; "Create work order" button.

**Acceptance criteria**

- [ ] When a work order exists, the button becomes a link to it.
- [ ] Reviewer does not see the create button.
- [ ] Water anomalies show m³ units and no emissions tile.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
