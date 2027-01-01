// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DecodeText, scramble } from "@/components/motion/DecodeText";
import { MotionToggle } from "@/components/motion/MotionToggle";
import { MOTION_SCRIPT, motionAllowed } from "@/components/motion/motion";
import { PointerTilt } from "@/components/motion/PointerTilt";
import { BuildingScene } from "@/components/overview/BuildingScene";
import { camera, drawScene, MAX_BEACONS } from "@/components/overview/scene";

// GI-38: figures end on their exact value, both switches stop motion, and the
// 3D model draws one labelled beacon per anomaly.

let reduced = false;

beforeEach(() => {
  reduced = false;
  window.localStorage.clear();
  delete document.documentElement.dataset.motion;
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  vi.stubGlobal("matchMedia", () => ({ matches: reduced, addEventListener: () => {}, removeEventListener: () => {} }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("DecodeText", () => {
  it("changes digits only, and none that are locked", () => {
    expect(scramble("RM 14,394", 9, 5)).toBe("RM 14,394");
    expect(scramble("RM 14,394", 0, 5)).toMatch(/^RM \d\d,\d{3}$/);
    expect(scramble("RM 14,394", 5, 5)).toMatch(/^RM 14,\d{3}$/);
  });

  it("starts and ends on the real figure", () => {
    const { container } = render(<DecodeText text="RM 14,394" />);
    expect(container.textContent).toBe("RM 14,394");
    act(() => vi.advanceTimersByTime(200));
    expect(container.textContent).not.toBe("RM 14,394");
    act(() => vi.advanceTimersByTime(1000));
    expect(container.textContent).toBe("RM 14,394");
  });

  it("gives a screen reader the real figure while the digits spin", () => {
    const { container } = render(<DecodeText text="RM 14,394" />);
    act(() => vi.advanceTimersByTime(200));
    const spinning = container.querySelector("[aria-hidden=true]");
    expect(spinning?.textContent).toMatch(/^RM \d\d,\d{3}$/);
    expect(spinning?.textContent).not.toBe("RM 14,394");
    spinning?.remove();
    expect(container.textContent).toBe("RM 14,394");
  });

  it("shows the real figure at once when paused halfway", () => {
    const { container } = render(
      <>
        <DecodeText text="RM 14,394" />
        <MotionToggle />
      </>,
    );
    act(() => vi.advanceTimersByTime(200));
    fireEvent.click(screen.getByRole("button", { name: "Pause animation" }));
    expect(container.textContent).toBe("RM 14,394");
  });

  it("stays still in a live region, when paused and with reduced motion", () => {
    const still = (ui: React.ReactElement) => {
      const { container } = render(ui);
      act(() => vi.advanceTimersByTime(200));
      expect(container.textContent).toBe("RM 14,394");
      cleanup();
    };
    still(
      <div aria-live="polite">
        <DecodeText text="RM 14,394" />
      </div>,
    );
    window.localStorage.setItem("icqs-motion", "off");
    still(<DecodeText text="RM 14,394" />);
    window.localStorage.clear();
    reduced = true;
    still(<DecodeText text="RM 14,394" />);
  });
});

describe("MotionToggle", () => {
  it("pauses, remembers it, and plays again", () => {
    render(<MotionToggle />);
    expect(motionAllowed()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Pause animation" }));
    expect(document.documentElement.dataset.motion).toBe("off");
    expect(motionAllowed()).toBe(false);

    cleanup();
    render(<MotionToggle />);
    fireEvent.click(screen.getByRole("button", { name: "Play animation" }));
    expect(document.documentElement.dataset.motion).toBe("on");
    expect(motionAllowed()).toBe(true);
  });
});

describe("the script that runs before the first paint", () => {
  const run = () => new Function(MOTION_SCRIPT)();

  it("applies a saved pause, and only that", () => {
    run();
    expect(document.documentElement.dataset.motion).toBeUndefined();
    window.localStorage.setItem("icqs-motion", "off");
    run();
    expect(document.documentElement.dataset.motion).toBe("off");
  });

  it("does nothing when storage is blocked", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
    });
    expect(run).not.toThrow();
    expect(document.documentElement.dataset.motion).toBeUndefined();
  });
});

describe("PointerTilt", () => {
  it("leans the card under the mouse and lets go of it after", () => {
    render(
      <>
        <PointerTilt />
        <div data-tilt="" data-testid="card" />
        <p>outside</p>
      </>,
    );
    const card = screen.getByTestId("card");
    const move = (target: Element, pointerType: string) =>
      target.dispatchEvent(Object.assign(new Event("pointermove", { bubbles: true }), { pointerType, clientX: 1, clientY: 1 }));
    move(card, "touch");
    expect(card.dataset.tilt).toBe("");
    move(card, "mouse");
    expect(card.dataset.tilt).toBe("on");
    move(screen.getByText("outside"), "mouse");
    expect(card.dataset.tilt).toBe("");
  });
});

describe("the 3D model", () => {
  it("is hidden from assistive technology and says it is illustrative", () => {
    const { container } = render(<BuildingScene beacons={[{ label: "A-101", severity: "critical" }]} />);
    expect(container.querySelector("canvas")?.getAttribute("aria-hidden")).toBe("true");
    expect(container.textContent).toContain("Illustrative model, not the real building.");
  });

  it("puts higher points higher and far points smaller", () => {
    const project = camera(700, 440, 0);
    expect(project(0, 2, 0).y).toBeLessThan(project(0, 0, 0).y);
    expect(project(0, 0, 4).depth).toBeGreaterThan(project(0, 0, -4).depth);
    expect(project(1, 0, 4).x - 350).toBeLessThan(project(1, 0, -4).x - 350);
  });

  it("draws one label per anomaly, inside the picture, from every angle", () => {
    const labels: { text: string; x: number; y: number }[] = [];
    const gradient = { addColorStop: () => {} };
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (target, key: string) =>
        key === "fillText"
          ? (text: string, x: number, y: number) => labels.push({ text, x, y })
          : key === "measureText"
            ? () => ({ width: 36 })
            : key === "createLinearGradient"
              ? () => gradient
              : (target[key] ?? (() => {})),
    }) as unknown as CanvasRenderingContext2D;
    const beacons = Array.from({ length: MAX_BEACONS + 1 }, (_, i) => ({ label: `A-10${i + 1}`, severity: "low" as const }));
    for (const angle of [-0.75, 0, 0.75]) {
      for (const [width, height] of [[708, 440], [358, 288]]) {
        labels.length = 0;
        drawScene(ctx, { width, height, time: 1, angle, beacons, font: "sans-serif" });
        expect(labels.map((l) => l.text).sort()).toEqual(beacons.slice(0, MAX_BEACONS).map((b) => b.label));
        for (const l of labels) {
          expect(l.x).toBeGreaterThan(26);
          expect(l.x).toBeLessThan(width - 26);
          expect(l.y).toBeGreaterThan(12);
        }
      }
    }
  });
});
