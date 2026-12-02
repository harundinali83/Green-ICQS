# GI-01 — Scaffold and CI quality gates

**GitHub issue:** [#1](https://github.com/harundinali83/Green-ICQS/issues/1) · **Labels:** foundation, mvp

**Area:** foundation · **Depends on:** none

**Goal:** a repo where every later ticket can be merged safely and deployed to Vercel.

**Scope**

- Next.js App Router with TypeScript `strict`, Tailwind, `zod`, Vitest and ESLint.
- The folder layout from `ARCHITECTURE.md` section 10: `src/app`, `src/components`, `src/server`, `src/data`, `src/domain`, `src/db`, `data/`, `scripts/`, `tests/`.
- A lint rule (`no-restricted-imports`) that stops `src/domain` importing Next.js, React, `fs`, `fetch` or `src/db`.
- `.github/workflows/ci.yml`: install, `tsc --noEmit`, lint, test, `next build`.
- `.env.example` with variable names only; `.env*` git-ignored.
- The repo linked to Vercel so every PR gets a preview URL.
- The static mockups already in `mockup/` keep deploying separately: move them to their own Vercel project (root directory `mockup/`) and point the existing project at the repo root for the Next.js app, or exclude `mockup/` from the app build. Either way the app build must not pick up `mockup/vercel.json`.

**Acceptance criteria**

- [ ] A PR with a type error, a lint error or a failing test is blocked by CI.
- [ ] The Next.js app and the mockups each have a working Vercel URL, and neither build breaks the other.
- [ ] `main` is protected: PR required, `ci.yml` must pass, no direct pushes.
- [ ] Importing `next` from a file under `src/domain` fails lint.
- [ ] A placeholder page deploys to a Vercel preview URL.
- [ ] The README says how to install, run, test and build.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
