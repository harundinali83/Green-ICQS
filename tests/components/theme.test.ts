import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// GI-38: the contrast of the colour tokens, the same on screen and on paper, worked out
// from globals.css itself so a changed token cannot slip below WCAG AA.

const css = readFileSync("src/app/globals.css", "utf8");

function tokens(block: string): Record<string, string> {
  return Object.fromEntries([...block.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
}

const set = tokens(css.slice(css.indexOf("@theme {"), css.indexOf("@layer base")));

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const TEXT: [string, string][] = [
  ...["ink", "ink-soft", "muted", "signal", "signal-hover", "gold", "critical", "success", "warning", "danger"].flatMap(
    (text): [string, string][] => [[text, "surface"], [text, "page"]],
  ),
  ...["critical", "high", "medium", "low", "open", "success", "danger"].map((c): [string, string] => [c, `${c}-tint`]),
  ["warning", "high-tint"],
  ["success-ink", "success-tint"],
  ["ink", "open-tint"],
  ["ink", "medium-tint"],
  ["ink", "primary-tint"],
  ["ink-soft", "primary-tint"],
  ["signal", "primary-tint"],
  ["muted", "primary-tint"],
  ["success", "primary-tint"],
  ["chart-onset", "surface"],
];

/** The header, the cost panel and filled buttons. */
const ON_BRAND: [string, string][] = [
  ...["header", "nav", "header-active", "primary", "primary-hover", "danger-solid", "danger-solid-hover"].map(
    (fill): [string, string] => ["#ffffff", fill],
  ),
  ["header-text", "header"],
  ["header-text", "nav"],
  ["header-muted", "header"],
  ["header", "header-accent"],
];

const LINES: [string, string][] = [
  ["field", "surface"],
  ["field", "page"],
  ["signal", "surface"],
  ["chart-baseline", "surface"],
  ["header-accent", "nav"],
  ["header-border", "header"],
];

describe("colour tokens", () => {
  const color = (name: string) => {
    const value = name.startsWith("#") ? name : set[name];
    if (!value) throw new Error(`No --color-${name} in globals.css`);
    return value;
  };
  it.each([...TEXT, ...ON_BRAND])("%s text on %s is at least 4.5:1", (text, background) => {
    expect(contrast(color(text), color(background))).toBeGreaterThanOrEqual(4.5);
  });
  it.each(LINES)("%s line on %s is at least 3:1", (line, background) => {
    expect(contrast(color(line), color(background))).toBeGreaterThanOrEqual(3);
  });
});

it("has one set of colours, so paper is ink on white too", () => {
  expect(tokens(css.slice(css.indexOf("@layer base")))).toEqual({});
  expect(contrast(set.surface, "#ffffff")).toBe(1);
  const print = css.slice(css.indexOf("@media print"));
  expect(print).toMatch(/html,\s*body:has\(\[data-print-report\]\) \{\s*background: #ffffff;/);
  expect(print).toMatch(/\.backdrop \{\s*display: none;/);
});

it("stops every animation for the pause button and for reduced motion", () => {
  expect(css).toMatch(/html\[data-motion="off"\] \*::after \{\s*animation: none !important/);
  expect(css).toContain("@media (prefers-reduced-motion: reduce)");
});
