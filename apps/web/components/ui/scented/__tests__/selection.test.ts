import { describe, expect, it } from "vitest";

import {
  isSameSelection,
  matchesSelection,
} from "@/components/ui/scented/selection";

describe("matchesSelection", () => {
  it("passes everything for all", () => {
    expect(matchesSelection({ type: "all" }, "a")).toBe(true);
  });

  it("passes only the listed values, so an empty list passes nothing", () => {
    expect(matchesSelection({ type: "only", values: ["a"] }, "a")).toBe(true);
    expect(matchesSelection({ type: "only", values: ["a"] }, "b")).toBe(false);
    expect(matchesSelection({ type: "only", values: [] }, "a")).toBe(false);
  });
});

describe("isSameSelection", () => {
  it("ignores order", () => {
    expect(
      isSameSelection(
        { type: "only", values: ["a", "b"] },
        { type: "only", values: ["b", "a"] }
      )
    ).toBe(true);
  });

  it("does not equate all with an empty list", () => {
    expect(
      isSameSelection<string>({ type: "all" }, { type: "only", values: [] })
    ).toBe(false);
  });
});
