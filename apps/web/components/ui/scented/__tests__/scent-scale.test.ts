import { describe, expect, it } from "vitest";

import { computeScentRatios } from "@/components/ui/scented/scent-scale";

describe("computeScentRatios", () => {
  it("is linear and zero-based by default", () => {
    const toRatio = computeScentRatios([4, 340, 120]);
    expect(toRatio(340)).toBe(1);
    expect(toRatio(120)).toBeCloseTo(120 / 340, 10);
    expect(toRatio(4)).toBeCloseTo(4 / 340, 10);
    expect(toRatio(0)).toBe(0);
  });

  it("handles a degenerate domain (all equal, > 0) without NaN", () => {
    const toRatio = computeScentRatios([7, 7, 7]);
    expect(toRatio(7)).toBe(1);
  });

  it("handles a degenerate domain of all zeros without NaN", () => {
    const toRatio = computeScentRatios([0, 0, 0]);
    expect(toRatio(0)).toBe(0);
  });

  it("supports a custom scale factory", () => {
    const toRatio = computeScentRatios([0, 100], (domain) => (value) => {
      const [min, max] = domain;
      return (value - min) / (max - min);
    });
    expect(toRatio(50)).toBe(0.5);
  });

  it("clamps a custom scale's output to [0, 1], even if it doesn't clamp itself", () => {
    // A deliberately non-conforming scale: unbounded linear, no clamping,
    // called with values outside the domain it was built from.
    const toRatio = computeScentRatios([0, 100], (domain) => (value) => {
      const [min, max] = domain;
      return (value - min) / (max - min);
    });
    expect(toRatio(500)).toBe(1);
    expect(toRatio(-500)).toBe(0);
  });
});
