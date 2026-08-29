"use client";

import * as React from "react";
import { DataFilterExtension } from "@deck.gl/extensions";
import { OrthographicView, type Layer, type PickingInfo } from "@deck.gl/core";
import { ArcLayer, PolygonLayer, ScatterplotLayer } from "@deck.gl/layers";
import DeckGL from "@deck.gl/react";

import {
  UnitHullShape,
  UnitNodeState,
  type UnitCanvasColor,
  type UnitCanvasLabel,
} from "@/components/canvas/types";

/**
 * SPIKE — a deck.gl rendering of the same data `unit-canvas.tsx` draws, for
 * comparison only. Not wired into anything.
 *
 * Takes the same typed-array props, so both components can be pointed at the
 * same mock layout and diffed by eye.
 */
type UnitDeckCanvasProps = {
  positions: Float32Array;
  radii: Float32Array;
  colors: Uint8ClampedArray;
  states?: Uint8Array;
  count?: number;
  edges?: Uint32Array;
  edgeWeights?: Float32Array;
  edgeStates?: Uint8Array;
  edgeCount?: number;
  hullPositions?: Float32Array;
  hullSizes?: Float32Array;
  hullShapes?: Uint8Array;
  hullCount?: number;
  labels?: readonly UnitCanvasLabel[];
  /** Milliseconds. Omit for an instant cut. */
  transitionDuration?: number;
  selectedColor?: UnitCanvasColor;
  focusRingColor?: UnitCanvasColor;
  hullColor?: UnitCanvasColor;
  /** Suspends the drag-to-pan controller, mirroring space-to-pan. */
  panEnabled?: boolean;
  onPick?: (index: number | null) => void;
};

const SELECTED_COLOR: UnitCanvasColor = [0x19, 0x88, 0xff, 0xff];
const FOCUS_RING_COLOR: UnitCanvasColor = [0xff, 0xff, 0xff, 0xff];
const HULL_COLOR: UnitCanvasColor = [0, 0, 0, 0.65 * 255];

const NODE_PLAIN_OPACITY = 0.9;
const NODE_DIMMED_OPACITY = 0.35;
const EDGE_PLAIN_OPACITY = 0.35;
const EDGE_DIMMED_OPACITY = 0.05;

const FOCUS_MIN_RADIUS = 8;
const FOCUS_RING_WIDTH = 3;

const VIEW = new OrthographicView({ id: "unit", flipY: true });

/** Bucket precedence, matching the regl component: focused > selected > linked. */
function toBuckets(states: Uint8Array | undefined, count: number) {
  const out = new Float32Array(count);
  if (!states) return out;
  for (let i = 0; i < count; i += 1) {
    const s = states[i];
    out[i] =
      s & UnitNodeState.focused
        ? 3
        : s & UnitNodeState.selected
          ? 1
          : s & UnitNodeState.linked
            ? 2
            : 0;
  }
  return out;
}

function hasHighlight(buckets: Float32Array) {
  for (let i = 0; i < buckets.length; i += 1) if (buckets[i] !== 0) return true;
  return false;
}

function UnitDeckCanvas({
  positions,
  radii,
  colors,
  states,
  count,
  edges,
  edgeWeights,
  edgeStates,
  edgeCount,
  hullPositions,
  hullSizes,
  hullShapes,
  hullCount,
  transitionDuration,
  selectedColor = SELECTED_COLOR,
  focusRingColor = FOCUS_RING_COLOR,
  hullColor = HULL_COLOR,
  panEnabled = true,
  onPick,
}: UnitDeckCanvasProps) {
  const nodeCount = Math.min(count ?? radii.length, radii.length);
  const drawnEdgeCount = edges
    ? Math.min(edgeCount ?? edges.length >> 1, edges.length >> 1)
    : 0;
  const drawnHullCount = hullPositions
    ? Math.min(
        hullCount ?? hullPositions.length >> 1,
        hullPositions.length >> 1
      )
    : 0;

  /**
   * ScatterplotLayer's position attribute is 3-component. Supplying binary
   * `size: 2` renders correctly, but is not honoured through the attribute
   * transition path — so positions are padded to xyz.
   */
  const positions3 = React.useMemo(() => {
    const out = new Float32Array(nodeCount * 3);
    for (let i = 0; i < nodeCount; i += 1) {
      out[i * 3] = positions[i * 2];
      out[i * 3 + 1] = positions[i * 2 + 1];
    }
    return out;
  }, [positions, nodeCount]);

  const nodeBuckets = React.useMemo(
    () => toBuckets(states, nodeCount),
    [states, nodeCount]
  );
  const edgeBuckets = React.useMemo(
    () => toBuckets(edgeStates, drawnEdgeCount),
    [edgeStates, drawnEdgeCount]
  );
  const dimmed = hasHighlight(nodeBuckets) || hasHighlight(edgeBuckets);

  /**
   * deck.gl cannot index one buffer from another either, so edge endpoints are
   * still resolved on the CPU exactly as the regl component does. This is not
   * a cost the framework removes.
   */
  const edgeGeometry = React.useMemo(() => {
    const endpoints = new Float32Array(drawnEdgeCount * 4);
    const endColors = new Uint8Array(drawnEdgeCount * 8);
    const widths = new Float32Array(drawnEdgeCount);
    if (!edges) return { endpoints, endColors, widths };
    for (let e = 0; e < drawnEdgeCount; e += 1) {
      const s = edges[e * 2];
      const t = edges[e * 2 + 1];
      if (s >= nodeCount || t >= nodeCount) continue;
      endpoints[e * 4] = positions[s * 2];
      endpoints[e * 4 + 1] = positions[s * 2 + 1];
      endpoints[e * 4 + 2] = positions[t * 2];
      endpoints[e * 4 + 3] = positions[t * 2 + 1];
      for (let c = 0; c < 4; c += 1) {
        endColors[e * 8 + c] = colors[s * 4 + c];
        endColors[e * 8 + 4 + c] = colors[t * 4 + c];
      }
      widths[e] = 1 + 3 * Math.min(1, Math.max(0, edgeWeights?.[e] ?? 0));
    }
    return { endpoints, endColors, widths };
  }, [edges, positions, colors, edgeWeights, drawnEdgeCount, nodeCount]);

  const hullPolygons = React.useMemo(() => {
    const rects: Array<{ polygon: number[][] }> = [];
    if (!hullPositions || !hullSizes) return rects;
    for (let h = 0; h < drawnHullCount; h += 1) {
      if (hullShapes?.[h] !== UnitHullShape.rect) continue;
      const cx = hullPositions[h * 2];
      const cy = hullPositions[h * 2 + 1];
      const w = hullSizes[h * 2] / 2;
      const hh = hullSizes[h * 2 + 1] / 2;
      rects.push({
        polygon: [
          [cx - w, cy - hh],
          [cx + w, cy - hh],
          [cx + w, cy + hh],
          [cx - w, cy + hh],
        ],
      });
    }
    return rects;
  }, [hullPositions, hullSizes, hullShapes, drawnHullCount]);

  const hullCircles = React.useMemo(() => {
    const circles: Array<{ position: [number, number]; radius: number }> = [];
    if (!hullPositions || !hullSizes) return circles;
    for (let h = 0; h < drawnHullCount; h += 1) {
      if (hullShapes?.[h] === UnitHullShape.rect) continue;
      circles.push({
        position: [hullPositions[h * 2], hullPositions[h * 2 + 1]],
        radius: hullSizes[h * 2] / 2,
      });
    }
    return circles;
  }, [hullPositions, hullSizes, hullShapes, drawnHullCount]);

  const transitions = transitionDuration
    ? {
        getPosition: transitionDuration,
        getRadius: transitionDuration,
        getFillColor: transitionDuration,
      }
    : undefined;

  const filterExtension = React.useMemo(
    () => [new DataFilterExtension({ filterSize: 1 })],
    []
  );

  /** One layer per bucket, filtered on the GPU rather than partitioned on the CPU. */
  const nodeLayer = (bucket: number) => {
    // The selected bucket takes the selection colour outright, so it must NOT
    // also supply a fill attribute: a binary attribute wins over an accessor
    // of the same name, and the constant would be silently ignored.
    const useSelectedFill = bucket === 1;
    const attributes = {
      getPosition: { value: positions3, size: 3 },
      getRadius: { value: radii, size: 1 },
      getFilterValue: { value: nodeBuckets, size: 1 },
      ...(useSelectedFill
        ? {}
        : { getFillColor: { value: colors, size: 4, normalized: true } }),
    };
    return new ScatterplotLayer({
      id: `nodes-${bucket}`,
      data: { length: nodeCount, attributes },
      radiusUnits: "common",
      radiusMinPixels: bucket === 3 ? FOCUS_MIN_RADIUS : 0,
      opacity:
        bucket === 0 ? (dimmed ? NODE_DIMMED_OPACITY : NODE_PLAIN_OPACITY) : 1,
      // The selected bucket takes the selection colour outright.
      ...(bucket === 1
        ? { getFillColor: selectedColor as [number, number, number, number] }
        : {}),
      stroked: bucket === 3,
      lineWidthUnits: "pixels" as const,
      lineWidthMinPixels: FOCUS_RING_WIDTH,
      getLineWidth: FOCUS_RING_WIDTH,
      getLineColor: focusRingColor as [number, number, number, number],
      filterRange: [bucket, bucket] as [number, number],
      extensions: filterExtension,
      transitions,
      pickable: bucket === 0 && Boolean(onPick),
      updateTriggers: { getFillColor: [colors, bucket, selectedColor] },
    });
  };

  const edgeLayer = (bucket: number) =>
    new ArcLayer({
      id: `edges-${bucket}`,
      data: {
        length: drawnEdgeCount,
        attributes: {
          getSourcePosition: {
            value: edgeGeometry.endpoints,
            size: 2,
            stride: 16,
            offset: 0,
          },
          getTargetPosition: {
            value: edgeGeometry.endpoints,
            size: 2,
            stride: 16,
            offset: 8,
          },
          getSourceColor: {
            value: edgeGeometry.endColors,
            size: 4,
            stride: 8,
            offset: 0,
            normalized: true,
          },
          getTargetColor: {
            value: edgeGeometry.endColors,
            size: 4,
            stride: 8,
            offset: 4,
            normalized: true,
          },
          getWidth: { value: edgeGeometry.widths, size: 1 },
          getFilterValue: { value: edgeBuckets, size: 1 },
        },
      },
      // Height 0 makes the arc a straight segment; ArcLayer is the only core
      // layer with a source-to-target colour gradient.
      getHeight: 0,
      widthUnits: "common" as const,
      opacity:
        bucket === 0 ? (dimmed ? EDGE_DIMMED_OPACITY : EDGE_PLAIN_OPACITY) : 1,
      filterRange: [bucket, bucket] as [number, number],
      extensions: filterExtension,
      pickable: false,
    });

  // Back to front, reproducing docplot's order exactly.
  const layers: Layer[] = [];
  if (hullCircles.length) {
    layers.push(
      new ScatterplotLayer({
        id: "hull-circles",
        data: hullCircles,
        getPosition: (d) => d.position,
        getRadius: (d) => d.radius,
        radiusUnits: "common",
        getFillColor: hullColor as [number, number, number, number],
        pickable: false,
      })
    );
  }
  if (hullPolygons.length) {
    layers.push(
      new PolygonLayer({
        id: "hull-rects",
        data: hullPolygons,
        getPolygon: (d) => d.polygon,
        getFillColor: hullColor as [number, number, number, number],
        stroked: false,
        pickable: false,
      })
    );
  }
  if (drawnEdgeCount) layers.push(edgeLayer(0));
  layers.push(nodeLayer(0));
  if (drawnEdgeCount) layers.push(edgeLayer(1), edgeLayer(2));
  layers.push(nodeLayer(1), nodeLayer(2));
  if (drawnEdgeCount) layers.push(edgeLayer(3));
  layers.push(nodeLayer(3));

  return (
    <DeckGL
      views={VIEW}
      /*
       * Dev builds turn luma.gl's `debug` on, which enables GPU timestamp
       * profiling. That opens a TIME_ELAPSED query per render pass, and WebGL2
       * allows only one at a time — every layer draw then fails with
       * INVALID_OPERATION and nothing renders. Off explicitly.
       */
      deviceProps={{ debug: false, debugGPUTime: false }}
      layers={layers}
      // Matches the regl component at the identity transform.
      initialViewState={{ target: [623, 210, 0], zoom: 0 }}
      controller={{
        dragPan: panEnabled,
        dragRotate: false,
        doubleClickZoom: false,
        scrollZoom: true,
        keyboard: false,
      }}
      onHover={(info: PickingInfo) =>
        onPick?.(info.index >= 0 ? info.index : null)
      }
      // DeckGL types `style` as CSSStyleDeclaration, so values are strings.
      style={{
        position: "absolute",
        top: "0",
        left: "0",
        right: "0",
        bottom: "0",
      }}
    />
  );
}

export { UnitDeckCanvas };
export type { UnitDeckCanvasProps };
