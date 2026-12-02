# BRIEF.md — ICQS Green Maintenance & Utility Savings Copilot (MVP)

## 1. Purpose

### Who It Is For
- **Primary MVP User — ICQS Facility / Energy Manager:** Oversees daily utility performance, maintenance follow-through, and energy/water efficiency at an ICQS border complex (such as Bangunan Sultan Iskandar, Sultan Abu Bakar, or Bukit Kayu Hitam).
- **Secondary MVP User — Facility Engineering / Maintenance Lead:** Reviews flagged equipment/utility anomalies and executes corrective work orders.
- **Stakeholder Context — Ministry of Home Affairs (MOHA / KDN):** Sole asset owner, utility budget custodian, and policy enforcer across 19 ICQS border complexes (representing RM26.87M in annual utility spend out of RM52.83M across 30 MOHA installations), aligned with **EECA 2024** (≥21,600 GJ/yr compliance threshold, ISO 50001 / Registered Energy Managers), **RMK-13**, and **WST 2040**.

### What Hurts Today
ICQS complexes run 24/7 operations—heavy HVAC/AHU cooling, continuous lighting, scanning equipment, and cold-chain systems—under maintenance contracts focused on activity checklists rather than measurable energy and water outcomes. Facility managers lack real-time visibility into utility spikes and anomalies, making it difficult to catch waste early, justify interventions, or prove progress toward the **15%–20% annual utility savings target (RM4.0M–RM5.3M/yr)**.

### MVP Success Criteria
Demonstrate a working, end-to-end **Monitor → Detect → Act → Track & Report** loop in a live web demo using realistic seeded/synthetic ICQS facility datasets so a reviewer can see how utility anomalies become actionable maintenance tasks and quantified RM / CO₂ savings.

---

## 2. Scope (MVP v1 vs. Out of Scope)

Rule of thumb: If a feature does not support the core **Monitor → Detect → Act → Track & Report** demo loop or pass a clear *"so that..."* user value check, it is out of scope for v1.

### In Scope (MVP v1)
- **Monitor:** View baseline vs. recent electricity and water consumption metrics for sample/pilot ICQS complexes (e.g., Bangunan Sultan Iskandar, Sultan Abu Bakar, Bukit Kayu Hitam).
- **Detect:** Surface rule-based / threshold-driven utility anomalies (such as abnormal AHU draw, off-peak/continuous load spikes, or water usage surges) with severity and likely cause.
- **Act:** Convert a detected anomaly into a structured maintenance work order/action item with recommended intervention steps and status tracking (`Open` → `In Progress` → `Resolved`).
- **Track & Report:** Calculate and display estimated cost savings (RM) and CO₂ reduction once an intervention is logged/resolved, plus a high-level summary tying savings to EECA 2024 / RMK-13 / WST 2040 targets.

### Deliberately Out of Scope (v2+ / Deferred)
- Live SCADA, BMS, or smart-meter hardware integration across all 19 ICQS complexes.
- Virtual Reality (VR) audits, Augmented Reality (AR) repair overlays, or subterranean leak simulation.
- Complex JKR contract procurement workflows, multi-year public reinvestment budgeting models, or role-based SSO/enterprise identity systems.
- Heavy ML training pipelines or real-time streaming infrastructure when deterministic rules and seeded time-series data satisfy the MVP.

---

## 3. Functionality (User Actions)

- **Facility / Energy Manager**
  - Select an ICQS complex or view baseline utility performance *so that* high-burden areas and deviations from baseline are immediately visible.
  - Inspect flagged anomalies (e.g., abnormal AHU consumption) *so that* potential energy or water waste can be prioritized before bills escalate.
  - Mark an intervention/work order as resolved and view updated estimated RM and CO₂ savings *so that* operational actions are tied to measurable efficiency outcomes.
- **Maintenance / Engineering Lead**
  - Filter active maintenance actions and inspect recommended diagnostic/repair steps *so that* technicians know what to check and can update task progress quickly.
- **MOHA / Policy Reviewer (Read-Only View)**
  - View aggregate MVP savings estimates and statutory alignment notes (EECA 2024, RMK-13, WST 2040) *so that* the operational tool connects clearly to policy and fiscal targets.

---

## 4. Technical Stack & Conventions (TypeScript)

- **Language & Framework:** TypeScript (`strict: true`) with a modern web framework suited to Vercel (e.g., Next.js App Router).
- **Data Modeling & Validation:** Define explicit TypeScript interfaces/types for complexes, utility readings, anomalies, work orders, and savings calculations; validate external/API inputs at runtime (e.g., with `zod`).
- **Domain Logic Isolation:** Keep anomaly detection rules and RM / CO₂ savings formulas in pure, deterministic TypeScript modules (easy to unit-test and explain during capstone defense).
- **Data Privacy for MVP:** Use synthetic, anonymized, or publicly presented capstone figures—never commit real restricted/classified border security or sensitive operational data to the repository.
- **Quality Gates:** Code must pass TypeScript typechecking (`tsc --noEmit`), linting, and production build (`npm run build`) with zero errors.

---

## 5. GitHub & Vercel Workflow

### GitHub
- **Repository Structure:** Keep the MVP in a clean single repository (`src/`, tests, `README.md`, `BRIEF.md`, `.env.example`).
- **Branching & PRs:** Protect `main`; develop changes on short-lived feature/fix branches and merge via Pull Requests.
- **CI Checks:** Run `tsc --noEmit`, lint, and build checks on PRs so broken types or builds are caught before merging.

### Vercel
- **Preview Deployments:** Every branch and PR automatically generates a Vercel Preview URL for testing UI flows and sharing demo links.
- **Production Deployment:** Merging into `main` triggers the production deployment on Vercel.
- **Environment Variables:** Store any API keys or configuration in Vercel Environment Variables (never hardcode secrets or commit `.env` files); document required variable names in `.env.example`.

---

## 6. Assumptions, Risks & Open Questions

- **Data Realism vs. Complexity:** Using seeded time-series JSON/mock data lets us build fast and reliably, while still modeling realistic ICQS utility baselines and anomalies. The JSON is versioned in the repo and loaded into the database.
- **Savings Formula Transparency:** Estimated RM and CO₂ savings in v1 should use clear, documented assumptions/factors so their methodology is transparent during capstone evaluation.
- **Open Questions (answered; see ARCHITECTURE.md section 13):**
  1. Which exact framework/package setup will be initialized first (e.g., Next.js + Tailwind)?
     **Answer:** Next.js App Router, TypeScript strict, Tailwind, zod, Drizzle ORM, Recharts and Vitest.
  2. Will the MVP persist work-order state changes in memory/client state, a lightweight database, or local/API routes?
     **Answer:** a lightweight hosted database, Neon Postgres, so every reviewer sees one shared demo state. Each environment uses its own Neon branch.
  3. Which 1–2 ICQS complexes and anomaly scenarios will serve as the primary walkthrough in the capstone demo?
     **Answer:** BSI Johor (AHU overconsumption) and KSAB (night-time water surge).