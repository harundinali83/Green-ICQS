// Short display ids shown on screens: anomalies "A-101", work orders "WO-031".
// The database keeps the real ids (deterministic anomaly ids, work-order uuids);
// these labels are only for people.

export const ANOMALY_LABEL_PATTERN = /^A-\d{3,}$/;
export const WORK_ORDER_LABEL_PATTERN = /^WO-\d{3,}$/;

/** The first anomaly label is A-101. */
export const FIRST_ANOMALY_NUMBER = 101;

function assertPositiveInt(n: number): void {
  if (!Number.isInteger(n) || n < 1) {
    throw new RangeError(`Display numbers are positive integers, got ${n}`);
  }
}

/** 101 → "A-101". */
export function formatAnomalyLabel(n: number): string {
  assertPositiveInt(n);
  return `A-${String(n).padStart(3, "0")}`;
}

/** 31 → "WO-031". */
export function formatWorkOrderLabel(n: number): string {
  assertPositiveInt(n);
  return `WO-${String(n).padStart(3, "0")}`;
}

/** "WO-031" → 31, or null if the text is not a work-order label. */
export function parseWorkOrderLabel(label: string): number | null {
  if (!WORK_ORDER_LABEL_PATTERN.test(label)) return null;
  const n = Number(label.slice(3));
  return n >= 1 ? n : null;
}

/** "A-101" → 101, or null if the text is not an anomaly label. */
export function parseAnomalyLabel(label: string): number | null {
  if (!ANOMALY_LABEL_PATTERN.test(label)) return null;
  const n = Number(label.slice(2));
  return n >= 1 ? n : null;
}

/** Anomaly id → label, for anomalies that already have one. */
export type AnomalyLabels = ReadonlyMap<string, string>;

/**
 * Gives each anomaly its display label.
 *
 * - An anomaly whose id is in `existing` keeps that label. The seed fixes
 *   A-101 to A-105 this way (GI-10), and a label never changes once given.
 * - Every other anomaly gets the next unused number, after the highest label
 *   in `existing` (or A-101 if there is none), in a stable order: by start
 *   time, then by id. So re-running the rules on the same data gives the same
 *   labels, whatever order the rules returned the anomalies in.
 *
 * Returns a new array ordered by label number; the input is not changed.
 */
export function assignAnomalyLabels<T extends { id: string; start: string }>(
  anomalies: readonly T[],
  existing: AnomalyLabels = new Map(),
): Array<T & { label: string }> {
  const used = new Set<number>();
  for (const [id, label] of existing) {
    const n = parseAnomalyLabel(label);
    if (n === null) throw new RangeError(`Invalid anomaly label for ${id}: ${label}`);
    if (used.has(n)) throw new RangeError(`Anomaly label ${label} is given twice`);
    used.add(n);
  }

  let next = Math.max(FIRST_ANOMALY_NUMBER - 1, ...used) + 1;
  const unlabelled = anomalies
    .filter((a) => !existing.has(a.id))
    .sort((a, b) => {
      const byStart = Date.parse(a.start) - Date.parse(b.start);
      if (byStart !== 0) return byStart;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  const newLabels = new Map(unlabelled.map((a) => [a.id, formatAnomalyLabel(next++)]));

  return anomalies
    .map((a) => ({ ...a, label: existing.get(a.id) ?? (newLabels.get(a.id) as string) }))
    .sort((a, b) => (parseAnomalyLabel(a.label) ?? 0) - (parseAnomalyLabel(b.label) ?? 0));
}
