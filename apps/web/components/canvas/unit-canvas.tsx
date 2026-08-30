"use client";

import * as React from "react";
import { OrthographicView, type OrthographicViewState } from "@deck.gl/core";
import DeckGL from "@deck.gl/react";

import {
  createCameraFlight,
  type CameraFlight,
} from "@/components/canvas/camera-tween";
import {
  buildPickIndex,
  pickPoint,
  pickRange,
  toLayout,
} from "@/components/canvas/picking";
import {
  buildLayers,
  hasHighlight,
  toBuckets,
} from "@/components/canvas/layers";
import {
  UnitHullShape,
  UnitNodeState,
  type UnitCanvasColor,
  type UnitCanvasLabel,
  type UnitCanvasTransform,
} from "@/components/canvas/types";
import { cn } from "@/lib/utils";

type UnitCanvasProps = Omit<React.ComponentProps<"div">, "children"> & {
  /**
   * Node centers in layout space, interleaved `[x0, y0, x1, y1, …]`, so
   * `length` is `2N`.
   */
  positions: Float32Array;
  /** Node radii in layout space, one per node, so `length` is `N`. */
  radii: Float32Array;
  /** Node fill colours, RGBA per node, so `length` is `4N`. */
  colors: Uint8ClampedArray;
  /**
   * Per-node `UnitNodeState` flags, one per node. Omit to draw every node
   * plain.
   */
  states?: Uint8Array;
  /**
   * How many nodes to draw. Defaults to everything the buffers hold, and is
   * clamped to that — pass it when the buffers are over-allocated capacity
   * with only a prefix in use.
   */
  count?: number;

  /**
   * Edge endpoints as node indices, interleaved `[source0, target0, …]`, so
   * `length` is `2E`. Edges draw beneath nodes, coloured as a gradient between
   * their endpoints. An edge naming an index at or beyond the node count is
   * skipped.
   */
  edges?: Uint32Array;
  /**
   * Edge weights in `0…1`, one per edge, driving stroke width over docplot's
   * range of 1–4 layout units. Defaults to 0.
   */
  edgeWeights?: Float32Array;
  /** Per-edge `UnitNodeState` flags, one per edge. */
  edgeStates?: Uint8Array;
  /** How many edges to draw. Clamped to what the buffers hold, like `count`. */
  edgeCount?: number;

  /**
   * Cluster hull centers in layout space, interleaved, so `length` is `2H`.
   * Hulls are filled shapes drawn behind everything.
   */
  hullPositions?: Float32Array;
  /**
   * Hull full width and height in layout units, interleaved. A circular hull
   * sets both to its diameter.
   */
  hullSizes?: Float32Array;
  /** Per-hull `UnitHullShape`. Defaults to all circles. */
  hullShapes?: Uint8Array;
  /** How many hulls to draw. */
  hullCount?: number;

  /** Camera transform. Defaults to the identity (layout units are CSS pixels). */
  transform?: UnitCanvasTransform;
  /**
   * Animate changes instead of cutting to them, in **milliseconds**. Applies to
   * the camera and to node position, radius, and colour alike.
   *
   * Omit for an instant cut, which is what a drag gesture wants — set this only
   * for moves issued by a control or an agent.
   */
  transition?: number;

  /** Fill for nodes and edges flagged `selected`. */
  selectedColor?: UnitCanvasColor;
  /** Ring drawn around nodes flagged `focused`. */
  focusRingColor?: UnitCanvasColor;
  /** Fill for cluster hulls. */
  hullColor?: UnitCanvasColor;

  /**
   * The node under the pointer, or null when there is none. Fires on
   * `pointerdown`, and on `pointermove` only when the result changes.
   *
   * Read `event.type` to tell a hover from a press. Deciding what a pick
   * *means* is the caller's; the canvas only answers where the pointer is.
   */
  onPick?: (index: number | null, event: React.PointerEvent) => void;
  /**
   * Every node whose center falls inside the dragged rectangle. Supplying this
   * enables the brush.
   *
   * Fires continuously while dragging, coalesced to one call per frame, so the
   * caller can show what is being selected as the rectangle is drawn — and
   * again on release with the final rectangle. A drag shorter than a few pixels
   * is a click and reports nothing at all.
   */
  onPickRange?: (indices: Uint32Array) => void;
  /**
   * Set false to suspend hit-testing — while a pan gesture owns the pointer,
   * for instance. Defaults to true.
   */
  pickingEnabled?: boolean;
  /**
   * Cluster labels, drawn in an SVG layer over the canvas at a constant size
   * on screen regardless of zoom.
   */
  labels?: readonly UnitCanvasLabel[];
  /** Label size in CSS pixels. */
  labelFontSize?: number;

  /** Called if a GPU device could not be created. */
  onError?: (error: Error) => void;
};

/** Fill for selected elements — docplot's `SELECTED_FILL`. */
const SELECTED_COLOR: UnitCanvasColor = [0x19, 0x88, 0xff, 0xff];
/** Ring around focused nodes — docplot strokes these white. */
const FOCUS_RING_COLOR: UnitCanvasColor = [0xff, 0xff, 0xff, 0xff];
/** Cluster hull fill — docplot fills these black at 0.65. */
const HULL_COLOR: UnitCanvasColor = [0, 0, 0, 0.65 * 255];

const IDENTITY_TRANSFORM: UnitCanvasTransform = { x: 0, y: 0, k: 1 };

/** A drag shorter than this in both axes is a click, not a brush. */
const BRUSH_THRESHOLD = 3;

/**
 * Label positions have to be corrected before paint, or a starting transition
 * shows one frame at its destination. React warns about useLayoutEffect during
 * SSR, where there is nothing to lay out anyway.
 */
const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect;

/** deck.gl's orthographic view puts +y downward, matching layout space. */
const VIEW = new OrthographicView({ id: "unit", flipY: true });

/**
 * Renders unit nodes, edges, and cluster hulls with deck.gl.
 *
 * This is a presentational component (see
 * `notes/adr/0002-adopt-deck-gl-and-gpu-layout.md`): it takes already-computed
 * typed arrays and a camera transform and builds a layer stack. It does not
 * fetch data, run layout, or derive selection state, and it does not own the
 * camera — `controller` is off, and gestures live in `useCamera`.
 *
 * Typed-array props are compared by reference, so pass a new array when the
 * contents change.
 */
function UnitCanvas({
  className,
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
  transform = IDENTITY_TRANSFORM,
  transition,
  selectedColor = SELECTED_COLOR,
  focusRingColor = FOCUS_RING_COLOR,
  hullColor = HULL_COLOR,
  onPick,
  onPickRange,
  pickingEnabled = true,
  labels,
  labelFontSize = 10,
  onError,
  "aria-label": ariaLabel = "Unit visualization",
  ...props
}: UnitCanvasProps) {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const [size, setSize] = React.useState({ width: 0, height: 0 });

  // Measured here rather than taken from deck.gl's `onResize`: the camera maths
  // needs a viewport before the first frame, and `onResize` only arrives once a
  // GPU device is up.
  React.useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    const measure = () =>
      setSize({
        width: element.clientWidth,
        height: element.clientHeight,
      });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const nodeCount = Math.max(
    0,
    Math.min(
      count ?? radii.length,
      radii.length,
      positions.length >> 1,
      colors.length >> 2,
      states ? states.length : Number.POSITIVE_INFINITY
    )
  );

  const drawnEdgeCount = edges
    ? Math.max(
        0,
        Math.min(
          edgeCount ?? edges.length >> 1,
          edges.length >> 1,
          edgeWeights ? edgeWeights.length : Number.POSITIVE_INFINITY,
          edgeStates ? edgeStates.length : Number.POSITIVE_INFINITY
        )
      )
    : 0;

  const drawnHullCount =
    hullPositions && hullSizes
      ? Math.max(
          0,
          Math.min(
            hullCount ?? hullPositions.length >> 1,
            hullPositions.length >> 1,
            hullSizes.length >> 1
          )
        )
      : 0;

  /**
   * deck.gl's position attribute is three-component. A binary attribute of
   * size 2 renders correctly but is not honoured through the transition path,
   * so positions are padded once per change rather than per frame.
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

  // docplot dims the plain layers whenever anything else stands out.
  const dimmed = hasHighlight(nodeBuckets) || hasHighlight(edgeBuckets);

  /**
   * Edge endpoints are resolved on the CPU, because a vertex attribute cannot
   * index into another buffer — deck.gl does not change that. Interleaved as
   * `[sx, sy, sz, tx, ty, tz]` and `[source RGBA, target RGBA]` so each pair
   * binds twice off one buffer with a stride.
   */
  const edgeGeometry = React.useMemo(() => {
    const endpoints = new Float32Array(drawnEdgeCount * 6);
    const endColors = new Uint8Array(drawnEdgeCount * 8);
    const widths = new Float32Array(drawnEdgeCount);
    if (!edges) return { endpoints, endColors, widths };

    for (let e = 0; e < drawnEdgeCount; e += 1) {
      const source = edges[e * 2];
      const target = edges[e * 2 + 1];
      // Dangling edges collapse to a zero-length, zero-alpha stroke.
      if (source >= nodeCount || target >= nodeCount) continue;

      endpoints[e * 6] = positions[source * 2];
      endpoints[e * 6 + 1] = positions[source * 2 + 1];
      endpoints[e * 6 + 3] = positions[target * 2];
      endpoints[e * 6 + 4] = positions[target * 2 + 1];

      for (let c = 0; c < 4; c += 1) {
        endColors[e * 8 + c] = colors[source * 4 + c];
        endColors[e * 8 + 4 + c] = colors[target * 4 + c];
      }
      // docplot's LINK_SCALE: weight 0–1 maps to 1–4 layout units.
      widths[e] = 1 + 3 * Math.min(1, Math.max(0, edgeWeights?.[e] ?? 0));
    }
    return { endpoints, endColors, widths };
  }, [edges, positions, colors, edgeWeights, drawnEdgeCount, nodeCount]);

  const layers = React.useMemo(
    () =>
      buildLayers({
        nodes: {
          positions: positions3,
          radii,
          colors,
          buckets: nodeBuckets,
          count: nodeCount,
          dimmed,
          selectedColor,
          focusRingColor,
          transition,
          pickable: false,
        },
        edges:
          drawnEdgeCount > 0
            ? {
                endpoints: edgeGeometry.endpoints,
                endColors: edgeGeometry.endColors,
                widths: edgeGeometry.widths,
                buckets: edgeBuckets,
                count: drawnEdgeCount,
                dimmed,
                selectedColor,
                transition,
              }
            : null,
        hulls:
          drawnHullCount > 0 && hullPositions && hullSizes
            ? {
                positions: hullPositions,
                sizes: hullSizes,
                shapes: hullShapes,
                count: drawnHullCount,
                color: hullColor,
              }
            : null,
      }),
    [
      positions3,
      radii,
      colors,
      nodeBuckets,
      nodeCount,
      dimmed,
      selectedColor,
      focusRingColor,
      transition,
      edgeGeometry,
      edgeBuckets,
      drawnEdgeCount,
      hullPositions,
      hullSizes,
      hullShapes,
      drawnHullCount,
      hullColor,
    ]
  );

  /**
   * Rebuilt only when position, radius, or count change — that is, on layout
   * updates, not per frame and not per pointer event. The index reads straight
   * out of the same arrays that are rendered, so the two can never disagree.
   */
  const pickIndex = React.useMemo(
    () => buildPickIndex(positions, radii, nodeCount),
    [positions, radii, nodeCount]
  );

  const interactionRef = React.useRef<HTMLDivElement>(null);
  const labelGroupRef = React.useRef<SVGGElement>(null);
  const labelsRef = React.useRef(labels);
  React.useEffect(() => {
    labelsRef.current = labels;
  });
  const lastPickRef = React.useRef<number | null>(null);
  const brushingRef = React.useRef(false);
  // The live rectangle, kept alongside the state copy so the frame-coalesced
  // range query always reads the newest one rather than a render-old closure.
  const brushRectRef = React.useRef<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);
  // Latches once the drag passes the click threshold, so pulling back inside it
  // keeps reporting rather than silently stranding the previous selection.
  const brushLatchedRef = React.useRef(false);
  const rangeFrameRef = React.useRef<number | null>(null);
  const [brush, setBrush] = React.useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);

  const onPickRef = React.useRef(onPick);
  const onPickRangeRef = React.useRef(onPickRange);
  React.useEffect(() => {
    onPickRef.current = onPick;
    onPickRangeRef.current = onPickRange;
  }, [onPick, onPickRange]);

  const pointerToCanvas = React.useCallback((event: React.PointerEvent) => {
    const element = interactionRef.current;
    if (!element) return null;
    const bounds = element.getBoundingClientRect();
    return [event.clientX - bounds.left, event.clientY - bounds.top] as const;
  }, []);

  /** Runs the range query and reports it, at most once per frame. */
  const emitRange = React.useCallback(() => {
    if (rangeFrameRef.current !== null) return;
    rangeFrameRef.current = requestAnimationFrame(() => {
      rangeFrameRef.current = null;
      const rect = brushRectRef.current;
      if (!rect || !brushLatchedRef.current) return;
      const start = toLayout(transform, rect.x0, rect.y0);
      const end = toLayout(transform, rect.x1, rect.y1);
      onPickRangeRef.current?.(
        pickRange(pickIndex, start[0], start[1], end[0], end[1])
      );
    });
  }, [pickIndex, transform]);

  React.useEffect(
    () => () => {
      if (rangeFrameRef.current !== null) {
        cancelAnimationFrame(rangeFrameRef.current);
        rangeFrameRef.current = null;
      }
    },
    []
  );

  const handlePointerMove = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const point = pointerToCanvas(event);
      if (!point) return;

      if (brushingRef.current) {
        const rect = brushRectRef.current;
        if (!rect) return;
        const next = { ...rect, x1: point[0], y1: point[1] };
        brushRectRef.current = next;
        setBrush(next);
        if (
          Math.abs(next.x1 - next.x0) >= BRUSH_THRESHOLD ||
          Math.abs(next.y1 - next.y0) >= BRUSH_THRESHOLD
        ) {
          brushLatchedRef.current = true;
        }
        emitRange();
        return;
      }
      if (!pickingEnabled || !onPickRef.current) return;
      const layout = toLayout(transform, point[0], point[1]);
      const hit = pickPoint(pickIndex, layout[0], layout[1]);
      // Only report transitions, so a hover held over one node is one call.
      if (hit === lastPickRef.current) return;
      lastPickRef.current = hit;
      onPickRef.current(hit, event);
    },
    [pickingEnabled, pickIndex, pointerToCanvas, transform, emitRange]
  );

  const handlePointerDown = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!pickingEnabled) return;
      const point = pointerToCanvas(event);
      if (!point) return;

      if (onPickRef.current) {
        const layout = toLayout(transform, point[0], point[1]);
        const hit = pickPoint(pickIndex, layout[0], layout[1]);
        lastPickRef.current = hit;
        onPickRef.current(hit, event);
      }
      if (onPickRangeRef.current && event.button === 0) {
        const rect = { x0: point[0], y0: point[1], x1: point[0], y1: point[1] };
        brushingRef.current = true;
        brushLatchedRef.current = false;
        brushRectRef.current = rect;
        setBrush(rect);
        event.currentTarget.setPointerCapture(event.pointerId);
      }
    },
    [pickingEnabled, pickIndex, pointerToCanvas, transform]
  );

  const handlePointerUp = React.useCallback(() => {
    if (!brushingRef.current) return;
    brushingRef.current = false;
    const rect = brushRectRef.current;
    const latched = brushLatchedRef.current;
    brushRectRef.current = null;
    brushLatchedRef.current = false;
    setBrush(null);
    // Pointer capture releases itself on pointerup and pointercancel.

    // Drop any frame still pending so the final rectangle is what lands, not
    // whatever the last coalesced move happened to hold.
    if (rangeFrameRef.current !== null) {
      cancelAnimationFrame(rangeFrameRef.current);
      rangeFrameRef.current = null;
    }
    // A drag that never passed the threshold is a click, not a brush.
    if (!rect || !latched) return;

    const start = toLayout(transform, rect.x0, rect.y0);
    const end = toLayout(transform, rect.x1, rect.y1);
    onPickRangeRef.current?.(
      pickRange(pickIndex, start[0], start[1], end[0], end[1])
    );
  }, [pickIndex, transform]);

  const handlePointerLeave = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (lastPickRef.current === null) return;
      lastPickRef.current = null;
      onPickRef.current?.(null, event);
    },
    []
  );

  /**
   * Labels live in the DOM, so while deck.gl interpolates the camera they have
   * to be moved to match. Writing attributes rather than re-rendering keeps a
   * camera flight at zero React renders, which is the whole reason the
   * transition is deck's to run.
   */
  const positionLabels = React.useCallback((camera: UnitCanvasTransform) => {
    const group = labelGroupRef.current;
    const current = labelsRef.current;
    if (!group || !current) return;
    for (let i = 0; i < group.children.length && i < current.length; i += 1) {
      const node = group.children[i] as SVGTextElement;
      node.setAttribute("x", String(current[i].x * camera.k + camera.x));
      node.setAttribute("y", String(current[i].y * camera.k + camera.y));
    }
  }, []);

  /**
   * The camera actually on screen. Equal to the prop except mid-flight, when
   * the prop is the destination and this is somewhere along the path.
   */
  const [shownCamera, setShownCamera] = React.useState(transform);
  const shownCameraRef = React.useRef(transform);
  const flightRef = React.useRef<{
    flight: CameraFlight;
    startedAt: number;
  } | null>(null);
  const flightFrameRef = React.useRef<number | null>(null);

  const applyCamera = React.useCallback(
    (camera: UnitCanvasTransform) => {
      shownCameraRef.current = camera;
      setShownCamera(camera);
      positionLabels(camera);
    },
    [positionLabels]
  );

  // Start, retarget, or cut, depending on whether a transition is configured.
  // Runs before paint so a starting flight never shows a frame at its
  // destination.
  const { x: targetX, y: targetY, k: targetK } = transform;
  useIsomorphicLayoutEffect(() => {
    const target = { x: targetX, y: targetY, k: targetK };
    const current = shownCameraRef.current;
    const settled =
      current.x === target.x &&
      current.y === target.y &&
      current.k === target.k;
    if (settled && !flightRef.current) return;

    const reduceMotion =
      typeof window !== "undefined" &&
      (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ??
        false);

    if (!transition || reduceMotion || size.width === 0 || size.height === 0) {
      flightRef.current = null;
      applyCamera(target);
      return;
    }

    flightRef.current = {
      flight: createCameraFlight(
        current,
        target,
        size.width,
        size.height,
        transition
      ),
      startedAt: performance.now(),
    };
    // Frame zero immediately, so the labels never flash at the destination.
    applyCamera(current);

    if (flightFrameRef.current !== null) return;
    const tick = () => {
      const active = flightRef.current;
      if (!active) {
        flightFrameRef.current = null;
        return;
      }
      const elapsed = performance.now() - active.startedAt;
      applyCamera(active.flight.at(elapsed));
      if (elapsed >= active.flight.duration) {
        flightRef.current = null;
        flightFrameRef.current = null;
        return;
      }
      flightFrameRef.current = requestAnimationFrame(tick);
    };
    flightFrameRef.current = requestAnimationFrame(tick);
  }, [
    targetX,
    targetY,
    targetK,
    transition,
    size.width,
    size.height,
    applyCamera,
  ]);

  React.useEffect(
    () => () => {
      if (flightFrameRef.current !== null) {
        cancelAnimationFrame(flightFrameRef.current);
        flightFrameRef.current = null;
      }
    },
    []
  );

  /**
   * The camera is a prop, so the view state is fully controlled and deck.gl's
   * own controller is off. `zoom` is log2 of the scale, and `target` is the
   * layout point at the viewport centre.
   */
  const viewState: OrthographicViewState = React.useMemo(
    () => ({
      target: [
        (size.width / 2 - shownCamera.x) / shownCamera.k,
        (size.height / 2 - shownCamera.y) / shownCamera.k,
        0,
      ],
      zoom: Math.log2(shownCamera.k),
    }),
    [size.width, size.height, shownCamera.x, shownCamera.y, shownCamera.k]
  );

  return (
    <div
      ref={rootRef}
      data-slot="unit-canvas"
      className={cn("relative h-full w-full overflow-hidden", className)}
      role="img"
      aria-label={ariaLabel}
      {...props}
    >
      <DeckGL
        views={VIEW}
        layers={layers}
        viewState={viewState}
        controller={false}
        /*
         * Dev builds turn luma.gl's `debug` on, which enables GPU timestamp
         * profiling. That opens a TIME_ELAPSED query per render pass, and
         * WebGL2 allows one at a time — every layer draw then fails and
         * nothing renders.
         */
        deviceProps={{ debug: false, debugGPUTime: false }}
        onError={onError}
        style={{
          position: "absolute",
          top: "0",
          left: "0",
          right: "0",
          bottom: "0",
        }}
      />
      {/*
        Labels and the brush rectangle stay in SVG over the canvas — the hybrid
        stack ADR 0001 called for, unchanged by the move to deck.gl.
      */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full text-muted-foreground"
        aria-hidden="true"
      >
        <g ref={labelGroupRef}>
          {labels?.map((label, i) => (
            <text
              key={`${label.text}-${i}`}
              x={label.x * transform.k + transform.x}
              y={label.y * transform.k + transform.y}
              textAnchor="middle"
              dominantBaseline="hanging"
              fontSize={labelFontSize}
              fill="currentColor"
            >
              {label.text}
            </text>
          ))}
        </g>
        {brush ? (
          <rect
            x={Math.min(brush.x0, brush.x1)}
            y={Math.min(brush.y0, brush.y1)}
            width={Math.abs(brush.x1 - brush.x0)}
            height={Math.abs(brush.y1 - brush.y0)}
            fill="none"
            stroke="currentColor"
            strokeDasharray="2 2"
          />
        ) : null}
      </svg>
      {/*
        A dedicated interaction surface above the canvas, rather than handlers
        on the root: the root spreads caller props and would let one clobber
        the other.
      */}
      <div
        ref={interactionRef}
        className="absolute inset-0"
        style={{ touchAction: "none" }}
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
      />
    </div>
  );
}

export { UnitCanvas, UnitNodeState, UnitHullShape };
export type {
  UnitCanvasProps,
  UnitCanvasTransform,
  UnitCanvasColor,
  UnitCanvasLabel,
};
