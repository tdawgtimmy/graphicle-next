import {
  DataFilterExtension,
  type DataFilterExtensionProps,
} from "@deck.gl/extensions";
import { ArcLayer, PolygonLayer, ScatterplotLayer } from "@deck.gl/layers";
import type { Layer } from "@deck.gl/core";

import {
  UnitHullShape,
  UnitNodeState,
  type UnitCanvasColor,
} from "@/components/canvas/types";

/**
 * Paint buckets, in back-to-front order.
 *
 * docplot assigns each element to exactly one bucket by precedence
 * (focused > selected > linked > plain) and then paints the buckets in a fixed
 * order. `focusedSelected` is split out because a focused node that is also
 * selected takes the selection fill, and a constant fill has to be a whole
 * layer's worth.
 */
const Bucket = {
  plain: 0,
  selected: 1,
  linked: 2,
  focused: 3,
  focusedSelected: 4,
} as const;

const BUCKET_COUNT = 5;

/** Opacity of the plain layer with nothing highlighted, and with something. */
const NODE_PLAIN_OPACITY = 0.9;
const NODE_DIMMED_OPACITY = 0.35;
/** The same for edges. docplot fades plain edges much harder than nodes. */
const EDGE_PLAIN_OPACITY = 0.35;
const EDGE_DIMMED_OPACITY = 0.05;

/** Focused nodes never draw smaller than this, in CSS pixels. */
const FOCUS_MIN_RADIUS = 8;
/** Focus ring thickness, in CSS pixels. */
const FOCUS_RING_WIDTH = 3;

/**
 * Stock layers declare positions as `type: 'float64'` and split them into fp64
 * high/low parts — `use64bitPositions()` is true for every coordinate system
 * except the offset ones. That is right for geographic data and wrong here:
 * layout coordinates are plain float32, and the fp64 split makes deck size an
 * external buffer at 8 bytes per component. Overriding one method opts out,
 * and is what lets a GPU-computed position buffer bind directly.
 */
class UnitScatterplotLayer<
  DataT = unknown,
  ExtraPropsT extends object = object,
> extends ScatterplotLayer<DataT, ExtraPropsT> {
  static layerName = "UnitScatterplotLayer";
  use64bitPositions() {
    return false;
  }
}

class UnitArcLayer<
  DataT = unknown,
  ExtraPropsT extends object = object,
> extends ArcLayer<DataT, ExtraPropsT> {
  static layerName = "UnitArcLayer";
  use64bitPositions() {
    return false;
  }
}

/** Every bucketed layer carries the filter extension's props. */
type Filtered = DataFilterExtensionProps<unknown>;

/**
 * Per-element bucket, derived from the state flags.
 *
 * `DataFilterExtension` filters on the GPU, so every bucket layer shares one
 * set of buffers and nothing is partitioned on the CPU — this pass produces a
 * single extra attribute, not a set of split arrays.
 */
function toBuckets(
  states: Uint8Array | undefined,
  count: number
): Float32Array {
  const out = new Float32Array(count);
  if (!states) return out;
  for (let i = 0; i < count; i += 1) {
    const state = states[i];
    const selected = (state & UnitNodeState.selected) !== 0;
    if (state & UnitNodeState.focused) {
      out[i] = selected ? Bucket.focusedSelected : Bucket.focused;
    } else if (selected) {
      out[i] = Bucket.selected;
    } else if (state & UnitNodeState.linked) {
      out[i] = Bucket.linked;
    }
  }
  return out;
}

function hasHighlight(buckets: Float32Array): boolean {
  for (let i = 0; i < buckets.length; i += 1) {
    if (buckets[i] !== Bucket.plain) return true;
  }
  return false;
}

const isSelectedBucket = (bucket: number) =>
  bucket === Bucket.selected || bucket === Bucket.focusedSelected;
const isFocusedBucket = (bucket: number) =>
  bucket === Bucket.focused || bucket === Bucket.focusedSelected;

type RGBA = [number, number, number, number];
const rgba = (color: UnitCanvasColor): RGBA => [
  color[0],
  color[1],
  color[2],
  color[3],
];

type NodeLayerInput = {
  positions: Float32Array;
  radii: Float32Array;
  colors: Uint8ClampedArray;
  buckets: Float32Array;
  count: number;
  dimmed: boolean;
  selectedColor: UnitCanvasColor;
  focusRingColor: UnitCanvasColor;
  transition?: number;
  pickable: boolean;
};

type EdgeLayerInput = {
  endpoints: Float32Array;
  endColors: Uint8Array;
  widths: Float32Array;
  buckets: Float32Array;
  count: number;
  dimmed: boolean;
  selectedColor: UnitCanvasColor;
  transition?: number;
};

type HullLayerInput = {
  positions: Float32Array;
  sizes: Float32Array;
  shapes: Uint8Array | undefined;
  count: number;
  color: UnitCanvasColor;
};

const filterExtensions = [new DataFilterExtension({ filterSize: 1 })];

function nodeLayer(bucket: number, input: NodeLayerInput): Layer {
  const selectedFill = isSelectedBucket(bucket);
  const focused = isFocusedBucket(bucket);
  return new UnitScatterplotLayer<unknown, Filtered>({
    id: `unit-nodes-${bucket}`,
    data: {
      length: input.count,
      attributes: {
        getPosition: { value: input.positions, size: 3 },
        getRadius: { value: input.radii, size: 1 },
        getFilterValue: { value: input.buckets, size: 1 },
        // A binary attribute wins over an accessor of the same name, so a
        // constant fill must not also supply one.
        ...(selectedFill
          ? {}
          : { getFillColor: { value: input.colors, size: 4 } }),
      },
    },
    radiusUnits: "common",
    radiusMinPixels: focused ? FOCUS_MIN_RADIUS : 0,
    opacity:
      bucket === Bucket.plain
        ? input.dimmed
          ? NODE_DIMMED_OPACITY
          : NODE_PLAIN_OPACITY
        : 1,
    ...(selectedFill ? { getFillColor: rgba(input.selectedColor) } : {}),
    stroked: focused,
    lineWidthUnits: "pixels",
    lineWidthMinPixels: FOCUS_RING_WIDTH,
    getLineWidth: FOCUS_RING_WIDTH,
    getLineColor: rgba(input.focusRingColor),
    filterRange: [bucket, bucket],
    extensions: filterExtensions,
    transitions: input.transition
      ? {
          getPosition: input.transition,
          getRadius: input.transition,
          getFillColor: input.transition,
        }
      : undefined,
    pickable: input.pickable,
    updateTriggers: { getFillColor: [input.colors, input.selectedColor] },
  }) as unknown as Layer;
}

function edgeLayer(bucket: number, input: EdgeLayerInput): Layer {
  const selectedStroke = isSelectedBucket(bucket);
  const endColor = { size: 4, stride: 8 };
  return new UnitArcLayer<unknown, Filtered>({
    id: `unit-edges-${bucket}`,
    data: {
      length: input.count,
      attributes: {
        // One buffer of [sx, sy, sz, tx, ty, tz] bound twice.
        getSourcePosition: {
          value: input.endpoints,
          size: 3,
          stride: 24,
          offset: 0,
        },
        getTargetPosition: {
          value: input.endpoints,
          size: 3,
          stride: 24,
          offset: 12,
        },
        getWidth: { value: input.widths, size: 1 },
        getFilterValue: { value: input.buckets, size: 1 },
        // One buffer of [source RGBA, target RGBA] bound twice.
        ...(selectedStroke
          ? {}
          : {
              getSourceColor: {
                value: input.endColors,
                offset: 0,
                ...endColor,
              },
              getTargetColor: {
                value: input.endColors,
                offset: 4,
                ...endColor,
              },
            }),
      },
    },
    // Height 0 makes the arc a straight segment. ArcLayer is the only core
    // layer with a source-to-target colour gradient; LineLayer has one colour.
    getHeight: 0,
    widthUnits: "common",
    opacity:
      bucket === Bucket.plain
        ? input.dimmed
          ? EDGE_DIMMED_OPACITY
          : EDGE_PLAIN_OPACITY
        : 1,
    ...(selectedStroke
      ? {
          getSourceColor: rgba(input.selectedColor),
          getTargetColor: rgba(input.selectedColor),
        }
      : {}),
    filterRange: [bucket, bucket],
    extensions: filterExtensions,
    transitions: input.transition
      ? {
          getSourcePosition: input.transition,
          getTargetPosition: input.transition,
        }
      : undefined,
    pickable: false,
    updateTriggers: {
      getSourceColor: [input.endColors, input.selectedColor],
      getTargetColor: [input.endColors, input.selectedColor],
    },
  }) as unknown as Layer;
}

type HullCircle = { position: [number, number]; radius: number };
type HullRect = { polygon: [number, number][] };

/** Circles and rectangles, split on the CPU — there are tens of these, not thousands. */
function hullLayers(input: HullLayerInput): Layer[] {
  const circles: HullCircle[] = [];
  const rects: HullRect[] = [];

  for (let h = 0; h < input.count; h += 1) {
    const cx = input.positions[h * 2];
    const cy = input.positions[h * 2 + 1];
    const halfWidth = input.sizes[h * 2] / 2;
    const halfHeight = input.sizes[h * 2 + 1] / 2;
    if (input.shapes?.[h] === UnitHullShape.rect) {
      rects.push({
        polygon: [
          [cx - halfWidth, cy - halfHeight],
          [cx + halfWidth, cy - halfHeight],
          [cx + halfWidth, cy + halfHeight],
          [cx - halfWidth, cy + halfHeight],
        ],
      });
    } else {
      // A circular hull sets both extents to its diameter.
      circles.push({ position: [cx, cy], radius: halfWidth });
    }
  }

  const layers: Layer[] = [];
  if (circles.length) {
    layers.push(
      new UnitScatterplotLayer<HullCircle>({
        id: "unit-hull-circles",
        data: circles,
        getPosition: (d) => d.position,
        getRadius: (d) => d.radius,
        radiusUnits: "common",
        getFillColor: rgba(input.color),
        pickable: false,
      }) as unknown as Layer
    );
  }
  if (rects.length) {
    layers.push(
      new PolygonLayer<HullRect>({
        id: "unit-hull-rects",
        data: rects,
        getPolygon: (d) => d.polygon,
        getFillColor: rgba(input.color),
        stroked: false,
        pickable: false,
      }) as unknown as Layer
    );
  }
  return layers;
}

/**
 * The whole layer stack, back to front, reproducing docplot's paint order:
 * hulls, plain edges, plain nodes, selected and linked edges, selected and
 * linked nodes, focused edges, focused nodes.
 */
function buildLayers(options: {
  nodes: NodeLayerInput;
  edges: EdgeLayerInput | null;
  hulls: HullLayerInput | null;
}): Layer[] {
  const { nodes, edges, hulls } = options;
  const layers: Layer[] = [];

  if (hulls && hulls.count > 0) layers.push(...hullLayers(hulls));

  const edgesFor = (bucket: number) =>
    edges && edges.count > 0 ? [edgeLayer(bucket, edges)] : [];

  layers.push(...edgesFor(Bucket.plain));
  layers.push(nodeLayer(Bucket.plain, nodes));
  layers.push(...edgesFor(Bucket.selected), ...edgesFor(Bucket.linked));
  layers.push(
    nodeLayer(Bucket.selected, nodes),
    nodeLayer(Bucket.linked, nodes)
  );
  layers.push(...edgesFor(Bucket.focused), ...edgesFor(Bucket.focusedSelected));
  layers.push(
    nodeLayer(Bucket.focused, nodes),
    nodeLayer(Bucket.focusedSelected, nodes)
  );

  return layers;
}

export { Bucket, BUCKET_COUNT, buildLayers, toBuckets, hasHighlight };
export type { NodeLayerInput, EdgeLayerInput, HullLayerInput };
