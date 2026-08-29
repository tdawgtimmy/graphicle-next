import { describe, expect, it } from "vitest";

import {
  buildPickIndex,
  pickPoint,
  pickRange,
  toLayout,
} from "@/components/canvas/picking";

/**
 * Four nodes on a diagonal with growing radii, plus one large node overlapping
 * the first, so precedence between overlapping circles is observable.
 *
 *   index 0 at (0, 0)     r 2
 *   index 1 at (10, 10)   r 3
 *   index 2 at (20, 20)   r 4
 *   index 3 at (1, 1)     r 8   — swallows index 0
 */
const positions = new Float32Array([0, 0, 10, 10, 20, 20, 1, 1]);
const radii = new Float32Array([2, 3, 4, 8]);
const index = buildPickIndex(positions, radii, 4);

describe("pickPoint", () => {
  it("finds the node whose circle contains the point", () => {
    expect(pickPoint(index, 10, 10)).toBe(1);
    expect(pickPoint(index, 20.5, 21)).toBe(2);
  });

  it("returns null outside every circle", () => {
    expect(pickPoint(index, 50, 50)).toBeNull();
    // Between nodes 1 and 2, inside neither.
    expect(pickPoint(index, 15, 15)).toBeNull();
  });

  it("tests the circle, not its bounding box", () => {
    // The corner of node 2's bounding box, well outside its radius of 4.
    // docplot's findPoint used an AABB and would have reported a hit here.
    expect(pickPoint(index, 23.5, 23.5)).toBeNull();
  });

  it("gives the highest index when circles overlap", () => {
    // (0, 0) is inside both node 0 (r 2) and node 3 (r 8). docplot scanned
    // backwards so the last-drawn point won; index 3 is drawn last.
    expect(pickPoint(index, 0, 0)).toBe(3);
  });

  it("respects the count, ignoring nodes past it", () => {
    const partial = buildPickIndex(positions, radii, 1);
    expect(pickPoint(partial, 0, 0)).toBe(0);
    expect(pickPoint(partial, 10, 10)).toBeNull();
  });
});

describe("pickRange", () => {
  it("collects nodes whose centers fall inside", () => {
    expect(Array.from(pickRange(index, -5, -5, 12, 12))).toEqual([0, 1, 3]);
  });

  it("takes what it encloses, not what it grazes", () => {
    // Node 2's circle (center 20,20 r 4) reaches into this box, but its center
    // does not — matching docplot's findPoints, which tested centers only.
    expect(Array.from(pickRange(index, 14, 14, 17, 17))).toEqual([]);
  });

  it("normalizes a rectangle dragged up and to the left", () => {
    expect(Array.from(pickRange(index, 12, 12, -5, -5))).toEqual([0, 1, 3]);
  });

  it("returns empty when nothing is inside", () => {
    expect(Array.from(pickRange(index, 100, 100, 200, 200))).toEqual([]);
  });
});

describe("toLayout", () => {
  it("inverts the camera transform", () => {
    const transform = { x: 30, y: -10, k: 2 };
    expect(toLayout(transform, 30, -10)).toEqual([0, 0]);
    expect(toLayout(transform, 50, 10)).toEqual([10, 10]);
  });
});
