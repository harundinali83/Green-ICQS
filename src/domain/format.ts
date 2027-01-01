import type { MeterUnit } from "./enums";
import type { Locale } from "./locale";
import { toMs, type Instant } from "./time";

// Number and date formatting for every screen (ticket GI-17). Pure: no clock,
// no locale from the environment, so the server and the browser print the
// same text and hydration never disagrees.
//
// Decided formats (GI-17 review, 3 Dec 2026):
// - RM: thousands separators, no decimals ("RM 14,088"); `compact` turns
//   millions into "RM 22.20M" for headline figures; `decimals` for rates.
// - kWh and m³: whole numbers with separators.
// - tCO₂e and percentages: one decimal.
// - Dates in Asia/Kuala_Lumpur (UTC+08:00, no daylight saving), 24-hour
//   clock: "2 Dec 2026", "2 Dec 2026, 14:00", "26 Nov – 2 Dec 2026".
//
// Month names and "million" follow the viewer's language (GI-37); numbers are
// written the same way in Malaysian English and Bahasa Malaysia.
//
// Anything that is not a finite number prints as an em dash.

/** What every formatter prints for a missing or non-finite value. */
export const MISSING = "—";

/** The real minus sign, so negative numbers line up with tabular figures. */
const MINUS = "−";

const MONTHS: Record<Locale, readonly string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  ms: ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogos", "Sep", "Okt", "Nov", "Dis"],
};
/** After a number of millions: "RM 22.20M", "RM 22.20 juta". */
const MILLION: Record<Locale, string> = { en: "M", ms: " juta" };
const OFFSET_MS = 8 * 60 * 60_000;
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

function isNumber(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** 1234567.891, 2 → "1,234,567.89"; always a plain hyphen-free absolute value. */
function grouped(abs: number, decimals: number): string {
  const fixed = abs.toFixed(decimals);
  const [whole, fraction] = fixed.split(".");
  const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction ? `${withCommas}.${fraction}` : withCommas;
}

/** A number with separators and a real minus sign: -1234.5, 1 → "−1,234.5". */
export function formatNumber(value: number | null | undefined, decimals = 0): string {
  if (!isNumber(value)) return MISSING;
  const text = grouped(Math.abs(value), decimals);
  // -0.04 rounds to "0.0": no sign on a zero.
  return value < 0 && /[1-9]/.test(text) ? `${MINUS}${text}` : text;
}

export interface RinggitOptions {
  /** 22_200_000 → "RM 22.20M" (millions only; smaller amounts stay in full). */
  compact?: boolean;
  /** Decimal places when not compact; 0 by default. */
  decimals?: number;
  locale?: Locale;
}

/** Ringgit: 14088 → "RM 14,088"; compact 22_200_000 → "RM 22.20M"; −50 → "−RM 50". */
export function formatRM(value: number | null | undefined, options: RinggitOptions = {}): string {
  if (!isNumber(value)) return MISSING;
  const abs = Math.abs(value);
  const decimals = options.decimals ?? 0;
  // Compare after rounding, so 999,999.6 prints "RM 1.00M", not "RM 1,000,000".
  const body =
    options.compact && Number(abs.toFixed(decimals)) >= 1_000_000
      ? `${grouped(abs / 1_000_000, 2)}${MILLION[options.locale ?? "en"]}`
      : grouped(abs, decimals);
  const sign = value < 0 && /[1-9]/.test(body) ? MINUS : "";
  return `${sign}RM ${body}`;
}

/**
 * Ringgit always in millions, for chart marks and target figures (GI-18):
 * 4_000_000 → "RM 4.0M", 510_000, 2 → "RM 0.51M", 0 → "RM 0".
 */
export function formatRMMillions(value: number | null | undefined, decimals = 1, locale: Locale = "en"): string {
  if (!isNumber(value)) return MISSING;
  const text = grouped(Math.abs(value) / 1_000_000, decimals);
  if (!/[1-9]/.test(text)) return "RM 0";
  return `${value < 0 ? MINUS : ""}RM ${text}${MILLION[locale]}`;
}

/** 55200 → "55,200 kWh". */
export function formatKwh(value: number | null | undefined): string {
  return isNumber(value) ? `${formatNumber(value)} kWh` : MISSING;
}

/** 30_627_640 → "30.63 GWh", for headline figures. */
export function formatGwh(kWh: number | null | undefined): string {
  return isNumber(kWh) ? `${formatNumber(kWh / 1_000_000, 2)} GWh` : MISSING;
}

/** 660 → "660 m³". */
export function formatM3(value: number | null | undefined): string {
  return isNumber(value) ? `${formatNumber(value)} m³` : MISSING;
}

/** The label of a meter unit: "kWh" or "m³" (the domain writes "m3"). */
export function unitLabel(unit: MeterUnit): string {
  return unit === "m3" ? "m³" : "kWh";
}

/** A reading in its own unit: (660, "m3") → "660 m³". */
export function formatQuantity(value: number | null | undefined, unit: MeterUnit): string {
  return unit === "m3" ? formatM3(value) : formatKwh(value);
}

/** 18.24 → "18.2 tCO₂e". */
export function formatTco2e(value: number | null | undefined): string {
  return isNumber(value) ? `${formatNumber(value, 1)} tCO₂e` : MISSING;
}

/** A value already in percent: 56.63 → "56.6%". */
export function formatPercent(value: number | null | undefined): string {
  return isNumber(value) ? `${formatNumber(value, 1)}%` : MISSING;
}

/** A fraction 0–1 as a percentage: 0.5663 → "56.6%". */
export function formatShare(fraction: number | null | undefined): string {
  return isNumber(fraction) ? formatPercent(fraction * 100) : MISSING;
}

/**
 * A change against baseline, in percent, with an arrow so the direction does
 * not rely on colour: 9.4 → "▲ +9.4%", −0.6 → "▼ −0.6%", 0 → "0.0%".
 */
export function formatDelta(percent: number | null | undefined): string {
  if (!isNumber(percent)) return MISSING;
  const text = formatNumber(Math.abs(percent), 1);
  if (!/[1-9]/.test(text)) return `${text}%`;
  return percent > 0 ? `▲ +${text}%` : `▼ ${MINUS}${text}%`;
}

interface LocalParts {
  year: number;
  month: number; // 0–11
  day: number;
  hour: number;
  minute: number;
}

/**
 * The Kuala Lumpur wall-clock parts of an instant. A bare "YYYY-MM-DD" (a due
 * date, a resolved-on date) is already a local calendar date and is read as is.
 */
function localParts(value: Instant): LocalParts {
  if (typeof value === "string") {
    const m = DATE_ONLY.exec(value);
    if (m) return { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]), hour: 0, minute: 0 };
  }
  const d = new Date(toMs(value) + OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth(),
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** A calendar month, 0 = January: 7 → "Aug", in Malay "Ogos". */
export function formatMonth(month: number, locale: Locale = "en"): string {
  return MONTHS[locale][month] ?? MISSING;
}

/** "2 Dec 2026". */
export function formatDate(value: Instant, locale: Locale = "en"): string {
  const p = localParts(value);
  return `${p.day} ${MONTHS[locale][p.month]} ${p.year}`;
}

/** "2 Dec" (no year), for lists within the demo period. */
export function formatDayMonth(value: Instant, locale: Locale = "en"): string {
  const p = localParts(value);
  return `${p.day} ${MONTHS[locale][p.month]}`;
}

/** "14:00", 24-hour. */
export function formatTime(value: Instant): string {
  const p = localParts(value);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/** "2 Dec 2026, 14:00". */
export function formatDateTime(value: Instant, locale: Locale = "en"): string {
  return `${formatDate(value, locale)}, ${formatTime(value)}`;
}

/** "27 Nov, 14:00": a time within the demo period, as in "since 27 Nov, 14:00". */
export function formatShortDateTime(value: Instant, locale: Locale = "en"): string {
  return `${formatDayMonth(value, locale)}, ${formatTime(value)}`;
}

/**
 * An inclusive range of local days: "26 Nov – 2 Dec 2026"; the same month
 * gives "1 – 7 Dec 2026", different years "28 Dec 2026 – 3 Jan 2027".
 */
export function formatDateRange(from: Instant, to: Instant, locale: Locale = "en"): string {
  const a = localParts(from);
  const b = localParts(to);
  if (a.year !== b.year) return `${formatDate(from, locale)} – ${formatDate(to, locale)}`;
  if (a.month !== b.month) return `${a.day} ${MONTHS[locale][a.month]} – ${formatDate(to, locale)}`;
  if (a.day !== b.day) return `${a.day} – ${formatDate(to, locale)}`;
  return formatDate(to, locale);
}
