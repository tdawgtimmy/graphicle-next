import { describe, expect, it } from "vitest";

import { VAN_WIJK } from "@/components/canvas/camera-tween";

/**
 * The interpolator is pure, so it is tested directly. The animation itself is
 * deck.gl's to run and needs a GPU, so it is verified in the browser rather
 * than here.
 */
const at = (
  start: { target: number[]; zoom: number },
  end: { target: number[]; zoom: number },
  t: number,
  width = 800
) =>
  VAN_WIJK.interpolateProps(
    { ...start, width, height: 600 },
    { ...end, width, height: 600 },
    t
  ) as { target: number[]; zoom: number };

const HERE = { target: [0, 0, 0], zoom: 0 };

describe("VanWijkInterpolator", () => {
  it("lands exactly on the endpoints", () => {
    const there = { target: [5000, 2000, 0], zoom: 3 };
    const start = at(HERE, there, 0);
    expect(start.target[0]).toBeCloseTo(0, 6);
    expect(start.zoom).toBeCloseTo(0, 6);

    const end = at(HERE, there, 1);
    expect(end.target[0]).toBeCloseTo(5000, 3);
    expect(end.target[1]).toBeCloseTo(2000, 3);
    expect(end.zoom).toBeCloseTo(3, 6);
  });

  it("pulls back between distant viewports rather than slewing across", () => {
    // The Van Wijk signature: a move between viewports that do not overlap
    // zooms out on the way. Linear interpolation would hold zoom flat at 4.
    const there = { target: [40000, 0, 0], zoom: 4 };
    const midway = at({ ...HERE, zoom: 4 }, there, 0.5);
    expect(midway.zoom).toBeLessThan(4 - 1);
  });

  it("does not pull back when the move is small", () => {
    // Within a screen or so, the path is essentially a straight pan.
    const there = { target: [100, 0, 0], zoom: 0 };
    const midway = at(HERE, there, 0.5);
    expect(midway.zoom).toBeCloseTo(0, 1);
    expect(midway.target[0]).toBeGreaterThan(0);
    expect(midway.target[0]).toBeLessThan(100);
  });

  it("moves monotonically along the path", () => {
    const there = { target: [1000, 0, 0], zoom: 0 };
    const xs = [0, 0.25, 0.5, 0.75, 1].map((t) => at(HERE, there, t).target[0]);
    for (let i = 1; i < xs.length; i += 1) {
      expect(xs[i]).toBeGreaterThan(xs[i - 1]);
    }
  });

  it("reports a longer natural duration for a longer flight", () => {
    const near = VAN_WIJK.getDuration(
      { ...HERE, width: 800, height: 600 },
      { target: [200, 0, 0], zoom: 0, width: 800, height: 600 }
    );
    const far = VAN_WIJK.getDuration(
      { ...HERE, width: 800, height: 600 },
      { target: [40000, 0, 0], zoom: 0, width: 800, height: 600 }
    );
    expect(far).toBeGreaterThan(near);
  });

  it("treats equal-zoom, equal-target views as no transition", () => {
    expect(VAN_WIJK.arePropsEqual(HERE, { target: [0, 0, 0], zoom: 0 })).toBe(
      true
    );
    expect(VAN_WIJK.arePropsEqual(HERE, { target: [1, 0, 0], zoom: 0 })).toBe(
      false
    );
  });
});
