import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import irradiance from "../../data/solar-irradiance.json";
import meters from "../../data/meters.json";
import teams from "../../data/teams.json";
import workOrders from "../../data/work-orders.json";
import { anomalyTitle } from "@/domain/anomalyTitle";
import { RuleIdSchema, SeveritySchema } from "@/domain/enums";
import { DEMO_FACTORS, SOLAR_FACTORS } from "@/domain/factors";
import { allAssumptions, targetProgress } from "@/domain/savings";
import { formatDate, formatRM, formatRMMillions } from "@/domain/format";
import { parseLocale } from "@/domain/locale";
import { DEFAULT_RULES_CONFIG, RULES, severityReason } from "@/domain/rules";
import type { Meter } from "@/domain/types";
import { InvalidTransitionError } from "@/domain/workOrder";
import { workOrderCreatedToast, workOrderTitle } from "@/domain/workOrderDraft";
import { MS_CONTENT, MS_SEEDED, MS_TITLES } from "@/i18n/ms/content";
import { MS_UI } from "@/i18n/ms/ui";
import { I18N, malayContent, malayTitle } from "@/i18n/translator";
import { splitAssumption } from "@/components/report/ReportScreen";
import { getSavingsReport } from "@/server/reporting";
import { ROLE_DISCLAIMER, ROLE_LABELS, ROLES, forbidden } from "@/server/auth";
import { seededRepositories } from "../server/seed-repos";

// GI-37: both languages are complete. A new screen string without Malay is a
// type error (UiKey); these tests cover what types cannot: placeholders, and
// English that arrives as data from the domain, the services and the seed.

const placeholders = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();

/** The line of `text` that holds `index`. */
const readLine = (text: string, index: number) => text.slice(text.lastIndexOf("\n", index) + 1, text.indexOf("\n", index));

/** The strings in `lines` that have no Malay. */
const untranslated = (lines: readonly string[]) => lines.filter((line) => malayContent(line) === null);

const ALL_METERS = meters as unknown as Meter[];

describe("dictionaries", () => {
  it.each(Object.entries(MS_UI))("%s keeps its placeholders", (english, malay) => {
    expect(malay.trim()).not.toBe("");
    expect(placeholders(malay)).toEqual(placeholders(english));
  });

  it.each(Object.entries({ ...MS_TITLES, ...MS_CONTENT, ...MS_SEEDED }))("content: %s uses only its own placeholders", (english, malay) => {
    expect(malay.trim()).not.toBe("");
    expect(placeholders(english)).toEqual(expect.arrayContaining(placeholders(malay)));
  });
});

describe("text that arrives as data has Malay", () => {
  // Each field is looked up the way its screen does it, so a seeded note that
  // only fits a pattern fails here instead of showing in English.
  it("seeded work orders", () => {
    const typed = workOrders.flatMap((o) => [
      ...o.steps.map((s) => ("note" in s ? s.note : null)),
      ...o.notes.map((n) => n.text),
      o.resolution?.summary,
    ]).filter((s): s is string => !!s);
    const fromApp = workOrders.flatMap((o) => [
      ...o.steps.map((s) => s.text),
      ...o.notes.map((n) => n.author),
      ...(o.resolution?.assumptions ?? []),
    ]);
    expect(typed.length).toBeGreaterThan(15);
    expect(fromApp.length).toBeGreaterThan(25);
    expect(typed.filter((s) => !(s in MS_SEEDED))).toEqual([]);
    expect(workOrders.map((o) => o.workOrder.title).filter((s) => malayTitle(s) === null)).toEqual([]);
    expect(untranslated(fromApp)).toEqual([]);
  });

  it("meters, zones, teams and roles", () => {
    // AHU-1 and the like are equipment tags, the same in both languages.
    const names = ALL_METERS.flatMap((m) => [m.name, m.location]).filter((n) => !/^AHU-\d+$/.test(n));
    expect(untranslated([...names, ...teams.map((t) => t.name), ...Object.values(ROLE_LABELS), ROLE_DISCLAIMER])).toEqual([]);
  });

  it("every rule's cause, condition and steps, on every meter", () => {
    const lines = RULES.flatMap((rule) => [
      rule.explanation,
      ...ALL_METERS.filter(rule.appliesTo).flatMap((m) => [rule.condition(m, DEFAULT_RULES_CONFIG), ...rule.playbook(m)]),
    ]);
    expect(lines.length).toBeGreaterThan(20);
    expect(untranslated(lines)).toEqual([]);
  });

  it("anomaly titles, work-order titles and severity reasons", () => {
    const lines = RuleIdSchema.options.flatMap((ruleId) => [
      anomalyTitle({ ruleId, meterName: "Chiller plant", deviationPercent: 38, ratio: 3.8 }),
      anomalyTitle({ ruleId, meterName: "Chiller plant", deviationPercent: null, ratio: null }),
      workOrderTitle({ ruleId, meterName: "Chiller plant", complexShortName: "BSI Johor", location: "Zone B" }),
    ]);
    const toast = workOrderCreatedToast({ workOrderLabel: "WO-031", anomalyLabel: "A-101", teamName: "BMS contractor" });
    const reasons = SeveritySchema.options.map((s) => severityReason(s, DEFAULT_RULES_CONFIG));
    expect(untranslated([...lines, toast.title, toast.message, ...reasons])).toEqual([]);
  });

  it("factor sources", () => {
    const sources = [...Object.values(DEMO_FACTORS), ...Object.values(SOLAR_FACTORS)].map((f) => f.source);
    expect(untranslated([...sources, irradiance.source])).toEqual([]);
  });

  it("the report's assumptions, whole and split, and its policy notes", async () => {
    const report = await getSavingsReport(undefined, {
      repos: seededRepositories(),
      now: () => new Date("2026-12-02T23:59:59+08:00"),
    });
    const lines = [...report.assumptions, ...allAssumptions(), ...targetProgress(1_000_000).assumptions];
    const parts = lines.map(splitAssumption).flatMap((p) => [p.name, p.caveat, p.source, /^RM|kgCO₂e/.test(p.value) ? "" : p.value]);
    expect(untranslated([...lines, ...parts.filter((p): p is string => !!p)])).toEqual([]);
    expect(untranslated([report.disclaimer, ...report.policyNotes.map((n) => n.text)])).toEqual([]);
  });

  it("messages of the work-order service and actions", () => {
    const files = ["src/server/workOrders.ts", "src/server/actions/workOrders.ts", "src/server/actions/demo.ts"];
    const messages = files.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/"([A-Z][a-z]+ [^"\n]*[a-z.])"|`(\$\{[^`\n]* (?:already has|is no longer|is resolved)[^`\n]*)`/g)]
        .filter((m) => !/^\s*(\/\/|\*|\/\*)/.test(readLine(m.input, m.index)))
        .map((m) => m[1] ?? m[2].replace("${what}", "notes").replace(/\$\{[^}]+\}/g, "WO-001")),
    );
    expect(messages.length).toBeGreaterThan(15);
    expect(untranslated(messages.filter((m) => m !== "Reset demo failed"))).toEqual([]);
  });

  it("refusals", () => {
    const lines = [
      ...ROLES.map((role) => forbidden(role, "startWork").message),
      new InvalidTransitionError("Resolved", "Open").message,
      new InvalidTransitionError("Open", "Resolved").message,
    ];
    expect(untranslated(lines)).toEqual([]);
  });
});

describe("translator", () => {
  const { en, ms } = I18N;

  it("returns English unchanged", () => {
    expect(en.t("Showing {n} of {total} open", { n: 3, total: 5 })).toBe("Showing 3 of 5 open");
    expect(en.tx("Chiller plant")).toBe("Chiller plant");
  });

  it("fills values into the Malay", () => {
    expect(ms.t("Showing {n} of {total} open", { n: 3, total: 5 })).toBe("Menunjukkan 3 daripada 5 yang terbuka");
  });

  it("translates the names inside a title", () => {
    expect(ms.tx("Investigate Chiller plant baseload creep — BSI Johor, Zone B")).toBe(
      "Siasat peningkatan beban asas Loji pendingin — BSI Johor, Zon B",
    );
    expect(ms.tx("Status changed Open → In progress.")).toBe("Status ditukar Terbuka → Sedang berjalan.");
  });

  it.each([
    "Gate key is with security.",
    "Half of the wiring done",
    "Isolator label created",
    "Baseline: 40 kWh at night",
    "Valve 2 on outside schedule",
    "Restore pump room access schedule",
    "Fix AHU-3 overconsumption — BSI Johor, Zone A, urgent",
    "Open",
    "High",
    "Required",
    "Energy",
  ])("leaves typed text as written: %s", (text) => {
    expect(ms.txTyped(text)).toBe(text);
    expect(ms.txTitle(text)).toBe(text);
  });

  it("translates generated titles and seeded notes", () => {
    expect(ms.txTitle("Fix AHU-3 overconsumption — BSI Johor, Zone A")).toBe(
      "Atasi penggunaan berlebihan AHU-3 — BSI Johor, Zon A",
    );
    expect(ms.txTitle("Trace night-time flow on water main")).toBe("Jejaki aliran waktu malam pada paip air utama");
    expect(ms.txTyped("Dampers OK.")).toBe("Peredam OK.");
  });

  it("formats dates and money", () => {
    expect(formatDate("2026-08-05T10:00:00+08:00", "ms")).toBe("5 Ogos 2026");
    expect(formatRMMillions(22_200_000, 2, "ms")).toBe("RM 22.20 juta");
    expect(formatRM(1234, { locale: "ms" })).toBe("RM 1,234");
  });
});

describe("parseLocale", () => {
  it("falls back to English", () => {
    expect(parseLocale("ms")).toBe("ms");
    expect(parseLocale("fr")).toBe("en");
    expect(parseLocale(undefined)).toBe("en");
  });
});
