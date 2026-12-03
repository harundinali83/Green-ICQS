// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { Modal } from "@/components/ui/Modal";

// The modal must not stay modal once its page is hidden or gone (GI-27).
// Next.js keeps a page it navigates away from mounted but hidden in React's
// <Activity>; an open <dialog> left behind made the next page inert (after
// Create work order, the work orders list could not be clicked). jsdom has no
// showModal(), so it is stubbed to set `open`, as in the dialog tests.

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(cleanup);

function page(mode: "visible" | "hidden") {
  return (
    <Activity mode={mode}>
      <Modal open onClose={() => {}} title="Create work order">
        <p>Body</p>
      </Modal>
    </Activity>
  );
}

describe("Modal", () => {
  it("closes its dialog when its page is hidden, and reopens it when shown again", () => {
    const { container, rerender } = render(page("visible"));
    const dialog = container.ownerDocument.querySelector("dialog")!;
    expect(dialog.open).toBe(true);

    rerender(page("hidden"));
    expect(dialog.open).toBe(false);

    rerender(page("visible"));
    expect(dialog.open).toBe(true);
  });

  it("closes its dialog when it unmounts", () => {
    const { container, unmount } = render(page("visible"));
    const dialog = container.ownerDocument.querySelector("dialog")!;
    expect(dialog.open).toBe(true);
    unmount();
    expect(dialog.open).toBe(false);
  });
});
