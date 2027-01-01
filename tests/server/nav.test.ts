import { describe, expect, it } from "vitest";
import { currentNavHref } from "@/components/shell/MainNav";

// GI-17: which nav item gets aria-current="page" on each route.

describe("currentNavHref", () => {
  it.each([
    ["/", "/"],
    ["/complexes/bsi-johor", "/"],
    ["/anomalies/A-101", "/"],
    ["/work-orders", "/work-orders"],
    ["/work-orders/WO-031", "/work-orders"],
    ["/report", "/report"],
    ["/energy", "/energy"],
    ["/solar", "/solar"],
  ])("%s marks %s", (path, expected) => {
    expect(currentNavHref(path)).toBe(expected);
  });

  it("marks nothing on an unknown page", () => {
    expect(currentNavHref("/nowhere")).toBeNull();
    expect(currentNavHref("/work-ordersx")).toBeNull();
    expect(currentNavHref(null)).toBeNull();
  });
});
