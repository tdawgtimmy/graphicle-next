import { quadtree, type Quadtree } from "d3-quadtree";

import type { UnitCanvasTransform } from "@/components/canvas/types";

/**
 * A spatial index over the same position and radius arrays the canvas renders
 * from, so hit-testing and rendering can never disagree about where a node is.
 *
 * docplot had no index at all: `findPoint` and `findPoints` were O(n) linear
 * scans. This replaces both, and serves the two query shapes the ADR calls
 * for — a point query for hover and click, and a rectangular range query for
 * brush selection.
 *
 * The index holds bare integer node indices, with accessors reading straight
 * out of the typed arrays. There is no intermediate per-node object.
 */
type PickIndex = {
  tree: Quadtree<number>;
  positions: Float32Array;
  radii: Float32Array;
  /** The largest radius in the set, used to bound the search. */
  maxRadius: number;
  count: number;
};

function buildPickIndex(
  positions: Float32Array,
  radii: Float32Array,
  count: number
): PickIndex {
  const tree = quadtree<number>()
    .x((i) => positions[i * 2])
    .y((i) => positions[i * 2 + 1]);

  let maxRadius = 0;
  const indices = new Array<number>(count);
  for (let i = 0; i < count; i += 1) {
    indices[i] = i;
    if (radii[i] > maxRadius) maxRadius = radii[i];
  }
  // addAll computes the extent once up front, rather than growing the tree.
  tree.addAll(indices);

  return { tree, positions, radii, maxRadius, count };
}

/** Screen pixels to layout space, inverting `pixel = point * k + [x, y]`. */
function toLayout(
  transform: UnitCanvasTransform,
  screenX: number,
  screenY: number
): [number, number] {
  return [
    (screenX - transform.x) / transform.k,
    (screenY - transform.y) / transform.k,
  ];
}

/**
 * The node whose circle contains the point, or null.
 *
 * Where circles overlap the highest index wins, matching docplot's `findPoint`,
 * which scanned backwards so the last-drawn point took precedence. Unlike
 * docplot this tests the circle rather than its bounding box, so the hit area
 * matches what is actually drawn.
 */
function pickPoint(index: PickIndex, x: number, y: number): number | null {
  const { tree, positions, radii, maxRadius } = index;
  let found = -1;

  tree.visit((node, x0, y0, x1, y1) => {
    if (!("length" in node)) {
      let leaf: typeof node | undefined = node;
      do {
        const i = leaf.data;
        if (i > found) {
          const dx = positions[i * 2] - x;
          const dy = positions[i * 2 + 1] - y;
          const r = radii[i];
          if (dx * dx + dy * dy <= r * r) found = i;
        }
        leaf = leaf.next;
      } while (leaf);
    }
    // Prune any quad that no node inside it could reach from.
    return (
      x0 > x + maxRadius ||
      x1 < x - maxRadius ||
      y0 > y + maxRadius ||
      y1 < y - maxRadius
    );
  });

  return found >= 0 ? found : null;
}

/**
 * Every node whose center falls inside the rectangle.
 *
 * Centers rather than circles, matching docplot's `findPoints` — a brush takes
 * what it encloses, not what it grazes.
 *
 * Returned in ascending index order. Quadtree traversal order is an internal
 * detail and would otherwise leak into every caller.
 */
function pickRange(
  index: PickIndex,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): Uint32Array {
  const { tree, positions } = index;
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  const found: number[] = [];

  tree.visit((node, nx0, ny0, nx1, ny1) => {
    if (!("length" in node)) {
      let leaf: typeof node | undefined = node;
      do {
        const i = leaf.data;
        const px = positions[i * 2];
        const py = positions[i * 2 + 1];
        if (px >= minX && px <= maxX && py >= minY && py <= maxY) {
          found.push(i);
        }
        leaf = leaf.next;
      } while (leaf);
    }
    return nx0 > maxX || nx1 < minX || ny0 > maxY || ny1 < minY;
  });

  // Typed arrays sort numerically by default, unlike Array.
  return Uint32Array.from(found).sort();
}

export { buildPickIndex, pickPoint, pickRange, toLayout };
export type { PickIndex };
