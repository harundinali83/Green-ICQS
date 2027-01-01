import { createElement, Fragment, type ReactNode } from "react";
import {
  formatDate,
  formatDateRange,
  formatDateTime,
  formatDayMonth,
  formatMonth,
  formatRM,
  formatRMMillions,
  formatShortDateTime,
  type RinggitOptions,
} from "@/domain/format";
import type { Locale } from "@/domain/locale";
import type { Instant } from "@/domain/time";
import { MS_CONTENT, MS_SEEDED, MS_TITLES } from "./ms/content";
import { MS_UI } from "./ms/ui";

// Translation (GI-37). English is the source text and doubles as the key, so
// the code stays readable and a missing key is a type error.
//
// - `t("Showing {n} of {total} open", { n, total })`: wording the screens own
//   (ms/ui.ts).
// - `rich(...)`: the same, where a value is a link or other element.
// - `tx(text)`: a whole English string that arrives as data: anomaly titles,
//   rule steps, assumptions, error messages and seeded work orders
//   (ms/content.ts). Only for text the app wrote.
// - `txTyped(text)`, `txTitle(text)`: for text a person may have typed. Only a
//   seeded string, or a title the app generated, is translated; the rest comes
//   back exactly as it was written, never half translated.
// - The `format…` functions are those of src/domain/format.ts in this language.

export type UiKey = keyof typeof MS_UI;
export type Values = Readonly<Record<string, string | number>>;

export interface I18n {
  locale: Locale;
  t: (key: UiKey, values?: Values) => string;
  rich: (key: UiKey, values: Readonly<Record<string, ReactNode>>) => ReactNode;
  tx: (text: string) => string;
  /** Notes, step notes and resolution summaries. */
  txTyped: (text: string) => string;
  /** Work-order titles. */
  txTitle: (text: string) => string;
  formatRM: (value: number | null | undefined, options?: Omit<RinggitOptions, "locale">) => string;
  formatRMMillions: (value: number | null | undefined, decimals?: number) => string;
  formatMonth: (month: number) => string;
  formatDate: (value: Instant) => string;
  formatDayMonth: (value: Instant) => string;
  formatDateTime: (value: Instant) => string;
  formatShortDateTime: (value: Instant) => string;
  formatDateRange: (from: Instant, to: Instant) => string;
}

const PLACEHOLDER = /\{(\w+)\}/g;

function fill(template: string, values: Values): string {
  return template.replace(PLACEHOLDER, (whole, name: string) => (name in values ? String(values[name]) : whole));
}

// ------------------------------------------------------------ data → Malay

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

interface Pattern {
  regex: RegExp;
  names: string[];
  target: string;
}

const EXACT = new Map<string, string>();

/** The entries with placeholders, as patterns; the others go into `EXACT`. */
function compile(entries: Readonly<Record<string, string>>): Pattern[] {
  const patterns: Pattern[] = [];
  for (const [source, target] of Object.entries(entries)) {
    const names = [...source.matchAll(PLACEHOLDER)].map((m) => m[1]);
    if (names.length === 0) {
      EXACT.set(source, target);
      continue;
    }
    const body = source.split(/\{\w+\}/).map(escape).join("(.+?)");
    patterns.push({ regex: new RegExp(`^${body}$`), names, target });
  }
  return patterns;
}

const TITLE_PATTERNS = compile(MS_TITLES);
const PATTERNS = [...TITLE_PATTERNS, ...compile(MS_CONTENT), ...compile(MS_SEEDED)];

/** Only what the seeded work orders say: the one exact match allowed for text a person may have typed. */
const SEEDED = new Map(Object.entries(MS_SEEDED));

/**
 * The Malay for an English string the domain, the services or the seed wrote,
 * or null when there is none. Values inside it ("Chiller plant" in "Restore
 * Chiller plant schedule") are translated too.
 */
export function malayContent(text: string): string | null {
  const exact = EXACT.get(text);
  if (exact !== undefined) return exact;
  for (const { regex, names, target } of PATTERNS) {
    const match = regex.exec(text);
    if (match) {
      return fill(target, Object.fromEntries(names.map((name, i) => [name, malayContent(match[i + 1]) ?? match[i + 1]])));
    }
  }
  return null;
}

/** "AHU-3": an equipment tag, the same in both languages. */
const EQUIPMENT_TAG = /^[A-Z]+-\d+$/;

/**
 * The Malay for a seeded title, or for one the app generated about a meter and
 * place it knows. Null for a title a person wrote, even one in the same shape
 * ("Restore pump room access schedule").
 */
export function malayTitle(title: string): string | null {
  const exact = SEEDED.get(title);
  if (exact !== undefined) return exact;
  for (const { regex, names, target } of TITLE_PATTERNS) {
    const match = regex.exec(title);
    if (!match) continue;
    const values = Object.fromEntries(names.map((name, i) => [name, match[i + 1]]));
    const known = (value: string | undefined) => value === undefined || EXACT.has(value) || EQUIPMENT_TAG.test(value);
    if (!known(values.meter) || !known(values.location)) continue;
    return fill(target, Object.fromEntries(Object.entries(values).map(([name, v]) => [name, EXACT.get(v) ?? v])));
  }
  return null;
}

// -------------------------------------------------------------- translators

function createI18n(locale: Locale): I18n {
  const template = (key: UiKey): string => (locale === "ms" ? MS_UI[key] : key);
  return {
    locale,
    t: (key, values = {}) => fill(template(key), values),
    rich: (key, values) =>
      createElement(
        Fragment,
        null,
        // Odd parts are placeholder names.
        ...template(key)
          .split(PLACEHOLDER)
          .map((part, i) => (i % 2 === 1 ? values[part] : part)),
      ),
    tx: (text) => (locale === "ms" ? (malayContent(text) ?? text) : text),
    txTyped: (text) => (locale === "ms" ? (SEEDED.get(text) ?? text) : text),
    txTitle: (text) => (locale === "ms" ? (malayTitle(text) ?? text) : text),
    formatRM: (value, options) => formatRM(value, { ...options, locale }),
    formatRMMillions: (value, decimals) => formatRMMillions(value, decimals, locale),
    formatMonth: (month) => formatMonth(month, locale),
    formatDate: (value) => formatDate(value, locale),
    formatDayMonth: (value) => formatDayMonth(value, locale),
    formatDateTime: (value) => formatDateTime(value, locale),
    formatShortDateTime: (value) => formatShortDateTime(value, locale),
    formatDateRange: (from, to) => formatDateRange(from, to, locale),
  };
}

export const I18N: Readonly<Record<Locale, I18n>> = { en: createI18n("en"), ms: createI18n("ms") };

/** English: the default for helpers called without a translator. */
export const EN = I18N.en;
