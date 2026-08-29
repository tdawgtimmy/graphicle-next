/**
 * Per-element render state, as bit flags packed into one `Uint8`.
 *
 * These collapse docplot's four separate `bitVector` layers (brushed/focused,
 * selected, linked, plain) into the single index-keyed attribute described in
 * `notes/decisions/unit-canvas.md`. Deriving the flags — deciding what is
 * selected or linked — belongs to the caller; the canvas only draws them.
 *
 * They combine: a node that is both `focused` and `selected` draws with the
 * focus ring *and* the selected fill.
 *
 * The same flags apply to edges.
 */
const UnitNodeState = {
  /** Nothing applies — draws in its own colour. */
  plain: 0,
  /** Part of the current selection. Draws in `selectedColor`. */
  selected: 1,
  /** Connected to the selection. Draws in its own colour, above `selected`. */
  linked: 2,
  /** Hovered or otherwise brought forward. Gains a ring and a minimum radius. */
  focused: 4,
} as const;

/** Hull outlines are either a circle or an axis-aligned rectangle. */
const UnitHullShape = {
  circle: 0,
  rect: 1,
} as const;

/**
 * Camera transform, in the shape `d3-zoom` produces: layout coordinates map to
 * CSS pixels as `pixel = point * k + [x, y]`.
 */
type UnitCanvasTransform = {
  x: number;
  y: number;
  k: number;
};

/**
 * A cluster label, positioned in layout space.
 *
 * Only clusters are ever labelled, never individual nodes, so these stay in the
 * DOM permanently rather than becoming a future SDF text pass — there are tens
 * of them, not thousands. Working out placement is layout work and belongs to
 * the caller, matching docplot's `layoutLabels`.
 */
type UnitCanvasLabel = {
  x: number;
  y: number;
  text: string;
};

/** An RGBA colour, each channel 0–255 — the same convention as `colors`. */
type UnitCanvasColor = readonly [number, number, number, number];

/**
 * Paint order, expressed as depth rather than as separate draw passes.
 *
 * docplot renders back to front: hulls, plain edges, plain nodes, selected and
 * linked edges, selected and linked nodes, focused edges, focused nodes. A
 * nearer (smaller) z wins the depth test, so writing each element's bucket into
 * `gl_Position.z` reproduces that order from a single instanced draw call per
 * kind, whatever order the instances arrive in.
 *
 * Indexed by bucket: plain, selected, linked, focused.
 */
const EDGE_DEPTH: readonly [number, number, number, number] = [
  0.9, 0.8, 0.78, 0.7,
];
const NODE_DEPTH: readonly [number, number, number, number] = [
  0.85, 0.75, 0.73, 0.65,
];
/** Hulls sit behind everything, masking whatever they contain. */
const HULL_DEPTH = 0.95;

export { UnitNodeState, UnitHullShape, EDGE_DEPTH, NODE_DEPTH, HULL_DEPTH };
export type { UnitCanvasTransform, UnitCanvasColor, UnitCanvasLabel };
