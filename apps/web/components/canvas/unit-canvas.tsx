"use client";

import * as React from "react";
import createREGL from "regl";

import {
  EDGE_DEPTH,
  HULL_DEPTH,
  NODE_DEPTH,
  UnitHullShape,
  UnitNodeState,
  type UnitCanvasColor,
  type UnitCanvasLabel,
  type UnitCanvasTransform,
} from "@/components/canvas/types";
import {
  currentView,
  fromView,
  startCameraTween,
  stepCameraTween,
  toView,
  type CameraTransition,
  type CameraTween,
} from "@/components/canvas/camera-tween";
import {
  buildPickIndex,
  pickPoint,
  pickRange,
  toLayout,
} from "@/components/canvas/picking";
import {
  EDGE_FRAGMENT_SHADER,
  EDGE_VERTEX_SHADER,
  HULL_FRAGMENT_SHADER,
  HULL_VERTEX_SHADER,
  NODE_FRAGMENT_SHADER,
  NODE_VERTEX_SHADER,
} from "@/components/canvas/shaders";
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
   * `length` is `2E`. Edges are drawn beneath nodes, coloured as a gradient
   * between their endpoints' colours. An edge naming an index at or beyond the
   * node count is skipped.
   */
  edges?: Uint32Array;
  /**
   * Edge weights in `0…1`, one per edge. Drives stroke width over docplot's
   * range of 1–4 layout units. Defaults to 0 (the thinnest stroke).
   */
  edgeWeights?: Float32Array;
  /** Per-edge `UnitNodeState` flags, one per edge. */
  edgeStates?: Uint8Array;
  /** How many edges to draw. Clamped to what the buffers hold, like `count`. */
  edgeCount?: number;

  /**
   * Cluster hull centers in layout space, interleaved, so `length` is `2H`.
   * Hulls are filled shapes drawn behind everything, masking what they contain.
   */
  hullPositions?: Float32Array;
  /**
   * Hull full width and height in layout units, interleaved, so `length` is
   * `2H`. A circular hull sets both to its diameter.
   */
  hullSizes?: Float32Array;
  /** Per-hull `UnitHullShape`, one per hull. Defaults to all circles. */
  hullShapes?: Uint8Array;
  /** How many hulls to draw. Clamped to what the buffers hold. */
  hullCount?: number;

  /** Camera transform. Defaults to the identity (layout units are CSS pixels). */
  transform?: UnitCanvasTransform;
  /**
   * Animate camera changes instead of jumping. Omit for an instant cut, which
   * is what a drag gesture wants — set this only for moves issued by a control
   * or an agent.
   *
   * The path is Van Wijk's, so a move between non-overlapping viewports pulls
   * back, travels, and drops in rather than slewing sideways at magnification.
   * A change arriving mid-flight retargets from the current position and speed,
   * and `prefers-reduced-motion` skips straight to the target.
   */
  transition?: CameraTransition | null;
  /**
   * Bump to force a re-upload of every buffer. Only needed when a typed array
   * is mutated in place — passing a new array is detected on its own.
   *
   * This is for buffers owned *outside* React — a worker client or layout
   * module reusing its allocations across updates. Mutating an array a
   * component itself holds trips React's compiler rules, and reallocating is
   * both idiomatic and cheap at that scale.
   */
  revision?: number;
  /** Overrides `window.devicePixelRatio` for the backing framebuffer. */
  pixelRatio?: number;
  /** Fill for nodes and edges flagged `selected`. */
  selectedColor?: UnitCanvasColor;
  /** Ring drawn around nodes flagged `focused`. */
  focusRingColor?: UnitCanvasColor;
  /** Fill for cluster hulls. */
  hullColor?: UnitCanvasColor;

  /**
   * The node under the pointer, or null when there is none. Fires on
   * `pointerdown`, and on `pointermove` only when the result changes — a hover
   * that stays on the same node does not re-fire.
   *
   * Read `event.type` to tell a hover from a press. Deciding what a pick
   * *means* is the caller's; the canvas only answers where the pointer is.
   */
  onPick?: (index: number | null, event: React.PointerEvent) => void;
  /**
   * Every node whose center falls inside a dragged rectangle, reported once on
   * release. Supplying this enables the brush; a drag shorter than a few pixels
   * is treated as a click and reports nothing.
   */
  onPickRange?: (indices: Uint32Array) => void;
  /**
   * Cluster labels, drawn in an SVG layer over the canvas at a constant size
   * on screen regardless of zoom.
   */
  labels?: readonly UnitCanvasLabel[];
  /** Label size in CSS pixels. */
  labelFontSize?: number;
  /**
   * Set false to suspend hit-testing — while a pan gesture owns the pointer,
   * for instance. Defaults to true.
   */
  pickingEnabled?: boolean;
  /** Called if a WebGL context could not be created, or regl failed to start. */
  onError?: (error: unknown) => void;
};

/** Fill for selected elements — docplot's `SELECTED_FILL`. */
const SELECTED_COLOR: UnitCanvasColor = [0x19, 0x88, 0xff, 0xff];
/** Ring around focused nodes — docplot strokes these white. */
const FOCUS_RING_COLOR: UnitCanvasColor = [0xff, 0xff, 0xff, 0xff];
/** Cluster hull fill — docplot fills these black at 0.65. */
const HULL_COLOR: UnitCanvasColor = [0, 0, 0, 0.65 * 255];

/** Opacity of plain nodes when nothing else is highlighted, and once it is. */
const NODE_PLAIN_ALPHA = 0.9;
const NODE_DIMMED_ALPHA = 0.35;
/** The same, for edges. docplot fades plain edges much harder than nodes. */
const EDGE_PLAIN_ALPHA = 0.35;
const EDGE_DIMMED_ALPHA = 0.05;

/** Focused nodes never draw smaller than this, in CSS pixels. */
const FOCUS_MIN_RADIUS = 8;
/** Focus ring thickness, in CSS pixels. */
const FOCUS_RING_WIDTH = 3;

const IDENTITY_TRANSFORM: UnitCanvasTransform = { x: 0, y: 0, k: 1 };

/**
 * The camera effect has to run before paint, so a starting transition never
 * shows a frame at its destination. React warns about useLayoutEffect during
 * SSR, where there is nothing to lay out anyway.
 */
const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect;

/** Unit quad corners, drawn as a triangle strip. */
const QUAD_CORNERS = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
/** Edge quad: x picks the endpoint, y is the perpendicular offset. */
const EDGE_CORNERS = new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]);

type Regl = ReturnType<typeof createREGL>;
type ReglBuffer = ReturnType<Regl["buffer"]>;

type SharedDrawProps = {
  instances: number;
  resolution: [number, number];
  camera: [number, number, number];
  feather: number;
};

type NodeDrawProps = SharedDrawProps & {
  plainAlpha: number;
  selectedColor: [number, number, number, number];
  focusRingColor: [number, number, number, number];
};

type EdgeDrawProps = SharedDrawProps & {
  plainAlpha: number;
  selectedColor: [number, number, number, number];
};

type HullDrawProps = SharedDrawProps & {
  hullColor: [number, number, number, number];
};

type Buffers = {
  quadCorner: ReglBuffer;
  edgeCorner: ReglBuffer;
  position: ReglBuffer;
  radius: ReglBuffer;
  color: ReglBuffer;
  state: ReglBuffer;
  edgeEndpoints: ReglBuffer;
  edgeColors: ReglBuffer;
  edgeWeight: ReglBuffer;
  edgeState: ReglBuffer;
  hullPosition: ReglBuffer;
  hullSize: ReglBuffer;
  hullShape: ReglBuffer;
};

type Commands = {
  node: (props: NodeDrawProps) => void;
  edge: (props: EdgeDrawProps) => void;
  hull: (props: HullDrawProps) => void;
};

/** 0–255 RGBA to the 0–1 vec4 the shaders want. */
function toVec4(color: UnitCanvasColor): [number, number, number, number] {
  return [color[0] / 255, color[1] / 255, color[2] / 255, color[3] / 255];
}

/** True if anything is selected, linked, or focused. */
function hasHighlight(states: Uint8Array | undefined, count: number): boolean {
  if (!states) return false;
  for (let i = 0; i < count; i += 1) {
    if (states[i] !== UnitNodeState.plain) return true;
  }
  return false;
}

/**
 * Renders unit nodes, edges, and cluster hulls with regl.
 *
 * This is a presentational component (see
 * `notes/adr/0001-adopt-regl-for-webgl-rendering.md`): it takes already-computed
 * typed arrays and a camera transform, and issues one instanced draw call per
 * kind. It does not fetch data, run layout, or derive selection state.
 *
 * Typed-array props are compared by reference. Pass a new array when the
 * contents change, or bump `revision` if you mutate one in place.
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
  revision = 0,
  pixelRatio,
  selectedColor = SELECTED_COLOR,
  focusRingColor = FOCUS_RING_COLOR,
  hullColor = HULL_COLOR,
  onPick,
  onPickRange,
  labels,
  labelFontSize = 10,
  pickingEnabled = true,
  onError,
  "aria-label": ariaLabel = "Unit visualization",
  ...props
}: UnitCanvasProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  const reglRef = React.useRef<Regl | null>(null);
  const buffersRef = React.useRef<Buffers | null>(null);
  const commandsRef = React.useRef<Commands | null>(null);
  const frameRef = React.useRef<number | null>(null);
  const sizeRef = React.useRef({ width: 0, height: 0, pixelRatio: 1 });
  const drawStateRef = React.useRef({
    nodes: 0,
    edges: 0,
    hulls: 0,
    camera: [0, 0, 1] as [number, number, number],
    nodePlainAlpha: NODE_PLAIN_ALPHA,
    edgePlainAlpha: EDGE_PLAIN_ALPHA,
    selectedColor: toVec4(SELECTED_COLOR),
    focusRingColor: toVec4(FOCUS_RING_COLOR),
    hullColor: toVec4(HULL_COLOR),
  });

  // Bumped on context restore to tear the regl instance down and rebuild it.
  const [epoch, setEpoch] = React.useState(0);
  const [failed, setFailed] = React.useState(false);

  const onErrorRef = React.useRef(onError);
  React.useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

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

  const drawnHullCount = hullPositions
    ? Math.max(
        0,
        Math.min(
          hullCount ?? hullPositions.length >> 1,
          hullPositions.length >> 1,
          hullSizes ? hullSizes.length >> 1 : 0,
          hullShapes ? hullShapes.length : Number.POSITIVE_INFINITY
        )
      )
    : 0;

  // These attributes are always bound, so stand in for absent props rather than
  // branching the draw commands on them.
  const stateData = React.useMemo(
    () => states ?? new Uint8Array(nodeCount),
    [states, nodeCount]
  );
  const edgeStateData = React.useMemo(
    () => edgeStates ?? new Uint8Array(drawnEdgeCount),
    [edgeStates, drawnEdgeCount]
  );
  const edgeWeightData = React.useMemo(
    () => edgeWeights ?? new Float32Array(drawnEdgeCount),
    [edgeWeights, drawnEdgeCount]
  );
  const hullShapeData = React.useMemo(
    () => hullShapes ?? new Uint8Array(drawnHullCount),
    [hullShapes, drawnHullCount]
  );

  /**
   * Edge endpoints are resolved on the CPU, because a vertex attribute cannot
   * index into another buffer. Interleaved as `[sx, sy, tx, ty]` and
   * `[sr, sg, sb, sa, tr, tg, tb, ta]` so each pair binds twice off one buffer
   * with a stride, instead of four separate uploads.
   *
   * This is why edges are suppressed during a position tween
   * (`notes/decisions/unit-canvas-camera-and-tweening.md`): rebuilding these
   * every frame would undo the point of mixing positions on the GPU.
   */
  const edgeGeometry = React.useMemo(() => {
    const endpoints = new Float32Array(drawnEdgeCount * 4);
    const endColors = new Uint8Array(drawnEdgeCount * 8);
    if (!edges) return { endpoints, endColors };

    for (let e = 0; e < drawnEdgeCount; e += 1) {
      const source = edges[e * 2];
      const target = edges[e * 2 + 1];
      // Dangling edges collapse to a zero-length, zero-alpha stroke, which the
      // fragment shader discards. docplot's splitLinks drops them the same way.
      if (source >= nodeCount || target >= nodeCount) continue;

      endpoints[e * 4] = positions[source * 2];
      endpoints[e * 4 + 1] = positions[source * 2 + 1];
      endpoints[e * 4 + 2] = positions[target * 2];
      endpoints[e * 4 + 3] = positions[target * 2 + 1];

      for (let c = 0; c < 4; c += 1) {
        endColors[e * 8 + c] = colors[source * 4 + c];
        endColors[e * 8 + 4 + c] = colors[target * 4 + c];
      }
    }
    return { endpoints, endColors };
    // `revision` covers in-place mutation of the same arrays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edges, positions, colors, drawnEdgeCount, nodeCount, revision]);

  // docplot dims the plain layers whenever anything else stands out
  // (`haveMods`). It is a pure function of what is being drawn, so it is
  // derived here rather than asked of the caller.
  const dimmed = React.useMemo(
    () =>
      hasHighlight(states, nodeCount) ||
      hasHighlight(edgeStates, drawnEdgeCount),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [states, nodeCount, edgeStates, drawnEdgeCount, revision]
  );

  const draw = React.useCallback(() => {
    const regl = reglRef.current;
    const commands = commandsRef.current;
    const { width, height } = sizeRef.current;
    if (!regl || !commands || width === 0 || height === 0) return;

    // We own canvas sizing, so poll to let regl pick the new drawing buffer up.
    regl.poll();
    regl.clear({ color: [0, 0, 0, 0], depth: 1 });

    const state = drawStateRef.current;
    const shared = {
      resolution: [width, height] as [number, number],
      camera: state.camera,
      feather: 1 / sizeRef.current.pixelRatio,
    };

    // Back to front. Depth keeps the layers correct within each call, but
    // across calls the order still decides what blends over what.
    if (state.hulls > 0) {
      commands.hull({
        ...shared,
        instances: state.hulls,
        hullColor: state.hullColor,
      });
    }
    if (state.edges > 0) {
      commands.edge({
        ...shared,
        instances: state.edges,
        plainAlpha: state.edgePlainAlpha,
        selectedColor: state.selectedColor,
      });
    }
    if (state.nodes > 0) {
      commands.node({
        ...shared,
        instances: state.nodes,
        plainAlpha: state.nodePlainAlpha,
        selectedColor: state.selectedColor,
        focusRingColor: state.focusRingColor,
      });
    }
  }, []);

  const scheduleDraw = React.useCallback(() => {
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      draw();
    });
  }, [draw]);

  // Create the regl context, its buffers, and the draw commands.
  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let regl: Regl;
    try {
      regl = createREGL({
        canvas,
        attributes: { alpha: true, antialias: false, depth: true },
        extensions: ["angle_instanced_arrays"],
      });
    } catch (error) {
      // A terminal, one-shot flag: WebGL either exists in this browser or it
      // does not, so this cannot cascade or repeat.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFailed(true);
      onErrorRef.current?.(error);
      return;
    }

    // regl bakes an attribute's GL type into the compiled command from the
    // buffer's dtype at creation time, so the buffers are typed up front and
    // every attribute names its type explicitly.
    const dynamic = (type: "float" | "uint8") =>
      regl.buffer({ type, usage: "dynamic" as const, length: 0 });

    const buffers: Buffers = {
      quadCorner: regl.buffer({ data: QUAD_CORNERS, type: "float" }),
      edgeCorner: regl.buffer({ data: EDGE_CORNERS, type: "float" }),
      position: dynamic("float"),
      radius: dynamic("float"),
      color: dynamic("uint8"),
      state: dynamic("uint8"),
      edgeEndpoints: dynamic("float"),
      edgeColors: dynamic("uint8"),
      edgeWeight: dynamic("float"),
      edgeState: dynamic("uint8"),
      hullPosition: dynamic("float"),
      hullSize: dynamic("float"),
      hullShape: dynamic("uint8"),
    };

    const shared = {
      primitive: "triangle strip" as const,
      count: 4,
      depth: { enable: true, mask: true, func: "lequal" as const },
      blend: {
        enable: true,
        func: {
          srcRGB: "one" as const,
          srcAlpha: "one" as const,
          dstRGB: "one minus src alpha" as const,
          dstAlpha: "one minus src alpha" as const,
        },
      },
    };

    const node = regl<object, object, NodeDrawProps>({
      ...shared,
      vert: NODE_VERTEX_SHADER,
      frag: NODE_FRAGMENT_SHADER,
      attributes: {
        corner: { buffer: buffers.quadCorner, size: 2, type: "float" },
        position: {
          buffer: buffers.position,
          size: 2,
          type: "float",
          divisor: 1,
        },
        radius: { buffer: buffers.radius, size: 1, type: "float", divisor: 1 },
        color: {
          buffer: buffers.color,
          size: 4,
          type: "uint8",
          normalized: true,
          divisor: 1,
        },
        state: { buffer: buffers.state, size: 1, type: "uint8", divisor: 1 },
      },
      uniforms: {
        resolution: regl.prop<NodeDrawProps, "resolution">("resolution"),
        camera: regl.prop<NodeDrawProps, "camera">("camera"),
        selectedColor: regl.prop<NodeDrawProps, "selectedColor">(
          "selectedColor"
        ),
        focusRingColor: regl.prop<NodeDrawProps, "focusRingColor">(
          "focusRingColor"
        ),
        plainAlpha: regl.prop<NodeDrawProps, "plainAlpha">("plainAlpha"),
        feather: regl.prop<NodeDrawProps, "feather">("feather"),
        bucketDepth: NODE_DEPTH as unknown as number[],
        focusMinRadius: FOCUS_MIN_RADIUS,
        focusRingWidth: FOCUS_RING_WIDTH,
      },
      instances: regl.prop<NodeDrawProps, "instances">("instances"),
    });

    const edge = regl<object, object, EdgeDrawProps>({
      ...shared,
      vert: EDGE_VERTEX_SHADER,
      frag: EDGE_FRAGMENT_SHADER,
      attributes: {
        corner: { buffer: buffers.edgeCorner, size: 2, type: "float" },
        // One buffer of [sx, sy, tx, ty] bound twice.
        sourcePosition: {
          buffer: buffers.edgeEndpoints,
          size: 2,
          type: "float",
          offset: 0,
          stride: 16,
          divisor: 1,
        },
        targetPosition: {
          buffer: buffers.edgeEndpoints,
          size: 2,
          type: "float",
          offset: 8,
          stride: 16,
          divisor: 1,
        },
        // One buffer of [source RGBA, target RGBA] bound twice.
        sourceColor: {
          buffer: buffers.edgeColors,
          size: 4,
          type: "uint8",
          normalized: true,
          offset: 0,
          stride: 8,
          divisor: 1,
        },
        targetColor: {
          buffer: buffers.edgeColors,
          size: 4,
          type: "uint8",
          normalized: true,
          offset: 4,
          stride: 8,
          divisor: 1,
        },
        weight: {
          buffer: buffers.edgeWeight,
          size: 1,
          type: "float",
          divisor: 1,
        },
        state: {
          buffer: buffers.edgeState,
          size: 1,
          type: "uint8",
          divisor: 1,
        },
      },
      uniforms: {
        resolution: regl.prop<EdgeDrawProps, "resolution">("resolution"),
        camera: regl.prop<EdgeDrawProps, "camera">("camera"),
        selectedColor: regl.prop<EdgeDrawProps, "selectedColor">(
          "selectedColor"
        ),
        plainAlpha: regl.prop<EdgeDrawProps, "plainAlpha">("plainAlpha"),
        feather: regl.prop<EdgeDrawProps, "feather">("feather"),
        bucketDepth: EDGE_DEPTH as unknown as number[],
      },
      instances: regl.prop<EdgeDrawProps, "instances">("instances"),
    });

    const hull = regl<object, object, HullDrawProps>({
      ...shared,
      vert: HULL_VERTEX_SHADER,
      frag: HULL_FRAGMENT_SHADER,
      attributes: {
        corner: { buffer: buffers.quadCorner, size: 2, type: "float" },
        position: {
          buffer: buffers.hullPosition,
          size: 2,
          type: "float",
          divisor: 1,
        },
        size: {
          buffer: buffers.hullSize,
          size: 2,
          type: "float",
          divisor: 1,
        },
        shape: {
          buffer: buffers.hullShape,
          size: 1,
          type: "uint8",
          divisor: 1,
        },
      },
      uniforms: {
        resolution: regl.prop<HullDrawProps, "resolution">("resolution"),
        camera: regl.prop<HullDrawProps, "camera">("camera"),
        hullColor: regl.prop<HullDrawProps, "hullColor">("hullColor"),
        feather: regl.prop<HullDrawProps, "feather">("feather"),
        depth: HULL_DEPTH,
      },
      instances: regl.prop<HullDrawProps, "instances">("instances"),
    });

    reglRef.current = regl;
    buffersRef.current = buffers;
    commandsRef.current = {
      node: node as unknown as Commands["node"],
      edge: edge as unknown as Commands["edge"],
      hull: hull as unknown as Commands["hull"],
    };
    setFailed(false);

    const onLost = (event: Event) => {
      // Preventing the default is what makes a restore possible at all.
      event.preventDefault();
    };
    const onRestored = () => setEpoch((value) => value + 1);
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);

    return () => {
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      commandsRef.current = null;
      buffersRef.current = null;
      reglRef.current = null;
      regl.destroy();
    };
  }, [epoch]);

  // Size the backing framebuffer to the container. Kept off React state: this
  // only ever needs to reach the canvas element and the next draw.
  React.useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const applySize = () => {
      const ratio = pixelRatio ?? window.devicePixelRatio ?? 1;
      const width = container.clientWidth;
      const height = container.clientHeight;
      sizeRef.current = { width, height, pixelRatio: ratio };
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      scheduleDraw();
    };

    applySize();
    const observer = new ResizeObserver(applySize);
    observer.observe(container);
    return () => observer.disconnect();
  }, [pixelRatio, scheduleDraw, epoch]);

  // One effect per buffer, so a change to any single attribute re-uploads only
  // that attribute — the reason these are kept as separate buffers at all.
  React.useEffect(() => {
    buffersRef.current?.position({
      data: positions,
      type: "float",
      usage: "dynamic",
    });
    scheduleDraw();
  }, [positions, revision, scheduleDraw, epoch]);

  React.useEffect(() => {
    buffersRef.current?.radius({
      data: radii,
      type: "float",
      usage: "dynamic",
    });
    scheduleDraw();
  }, [radii, revision, scheduleDraw, epoch]);

  React.useEffect(() => {
    // regl handles a Uint8ClampedArray at runtime but its types omit it, so
    // hand it a zero-copy Uint8Array view over the same bytes.
    const bytes = new Uint8Array(
      colors.buffer,
      colors.byteOffset,
      colors.length
    );
    buffersRef.current?.color({ data: bytes, type: "uint8", usage: "dynamic" });
    scheduleDraw();
  }, [colors, revision, scheduleDraw, epoch]);

  React.useEffect(() => {
    buffersRef.current?.state({
      data: stateData,
      type: "uint8",
      usage: "dynamic",
    });
    scheduleDraw();
  }, [stateData, revision, scheduleDraw, epoch]);

  React.useEffect(() => {
    const buffers = buffersRef.current;
    if (!buffers) return;
    buffers.edgeEndpoints({
      data: edgeGeometry.endpoints,
      type: "float",
      usage: "dynamic",
    });
    buffers.edgeColors({
      data: edgeGeometry.endColors,
      type: "uint8",
      usage: "dynamic",
    });
    scheduleDraw();
  }, [edgeGeometry, scheduleDraw, epoch]);

  React.useEffect(() => {
    buffersRef.current?.edgeWeight({
      data: edgeWeightData,
      type: "float",
      usage: "dynamic",
    });
    scheduleDraw();
  }, [edgeWeightData, revision, scheduleDraw, epoch]);

  React.useEffect(() => {
    buffersRef.current?.edgeState({
      data: edgeStateData,
      type: "uint8",
      usage: "dynamic",
    });
    scheduleDraw();
  }, [edgeStateData, revision, scheduleDraw, epoch]);

  React.useEffect(() => {
    const buffers = buffersRef.current;
    if (!buffers) return;
    buffers.hullPosition({
      data: hullPositions ?? new Float32Array(0),
      type: "float",
      usage: "dynamic",
    });
    buffers.hullSize({
      data: hullSizes ?? new Float32Array(0),
      type: "float",
      usage: "dynamic",
    });
    scheduleDraw();
  }, [hullPositions, hullSizes, revision, scheduleDraw, epoch]);

  React.useEffect(() => {
    buffersRef.current?.hullShape({
      data: hullShapeData,
      type: "uint8",
      usage: "dynamic",
    });
    scheduleDraw();
  }, [hullShapeData, revision, scheduleDraw, epoch]);

  // The camera actually being drawn. Equal to the prop except while a
  // transition is in flight, when the prop is the destination and this is where
  // the spring has got to. The prop stays the only writer — these frames are
  // derived, never authoritative.
  const shownTransformRef = React.useRef(transform);
  const cameraTweenRef = React.useRef<CameraTween | null>(null);
  const animationRef = React.useRef<number | null>(null);
  const lastFrameRef = React.useRef(0);

  const labelGroupRef = React.useRef<SVGGElement>(null);
  const labelsRef = React.useRef(labels);
  // Declared before the camera effect below, so it is fresh when that runs.
  useIsomorphicLayoutEffect(() => {
    labelsRef.current = labels;
  });

  const applyCamera = React.useCallback((next: UnitCanvasTransform) => {
    shownTransformRef.current = next;
    drawStateRef.current.camera = [next.x, next.y, next.k];

    // Labels live in the DOM, so they are moved by writing attributes rather
    // than by re-rendering — a camera tween costs no React renders.
    const group = labelGroupRef.current;
    const current = labelsRef.current;
    if (!group || !current) return;
    for (let i = 0; i < group.children.length && i < current.length; i += 1) {
      const node = group.children[i] as SVGTextElement;
      node.setAttribute("x", String(current[i].x * next.k + next.x));
      node.setAttribute("y", String(current[i].y * next.k + next.y));
    }
  }, []);

  const runAnimation = React.useCallback(() => {
    if (animationRef.current !== null) return;
    lastFrameRef.current = performance.now();
    const tick = () => {
      const now = performance.now();
      const dt = Math.min((now - lastFrameRef.current) / 1000, 0.1);
      lastFrameRef.current = now;

      const tween = cameraTweenRef.current;
      let running = false;
      if (tween) {
        const { width, height } = sizeRef.current;
        const settled = stepCameraTween(tween, dt);
        applyCamera(fromView(currentView(tween), width, height));
        if (settled) {
          cameraTweenRef.current = null;
        } else {
          running = true;
        }
      }

      draw();
      animationRef.current = running ? requestAnimationFrame(tick) : null;
    };
    animationRef.current = requestAnimationFrame(tick);
  }, [applyCamera, draw]);

  // Stop the loop on unmount.
  React.useEffect(
    () => () => {
      if (animationRef.current !== null) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }
    },
    []
  );

  const { x: targetX, y: targetY, k: targetK } = transform;
  useIsomorphicLayoutEffect(() => {
    const target = { x: targetX, y: targetY, k: targetK };
    const { width, height } = sizeRef.current;
    const current = shownTransformRef.current;
    const unchanged =
      current.x === target.x &&
      current.y === target.y &&
      current.k === target.k;
    if (unchanged && !cameraTweenRef.current) return;

    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (!transition || reduceMotion || width === 0 || height === 0) {
      cameraTweenRef.current = null;
      applyCamera(target);
      scheduleDraw();
      return;
    }

    const tween = startCameraTween(
      toView(current, width, height),
      toView(target, width, height),
      transition,
      cameraTweenRef.current
    );
    cameraTweenRef.current = tween;
    // Apply frame zero synchronously. React has already rendered the labels at
    // the destination; without this they would show there until the first
    // animation frame lands, which is exactly the flash a layout effect is
    // here to prevent.
    applyCamera(fromView(currentView(tween), width, height));
    runAnimation();
  }, [
    targetX,
    targetY,
    targetK,
    transition,
    applyCamera,
    runAnimation,
    scheduleDraw,
  ]);

  // Everything that only feeds uniforms or instance counts — no re-upload.
  React.useEffect(() => {
    const state = drawStateRef.current;
    state.nodes = nodeCount;
    state.edges = drawnEdgeCount;
    state.hulls = drawnHullCount;
    state.nodePlainAlpha = dimmed ? NODE_DIMMED_ALPHA : NODE_PLAIN_ALPHA;
    state.edgePlainAlpha = dimmed ? EDGE_DIMMED_ALPHA : EDGE_PLAIN_ALPHA;
    state.selectedColor = toVec4(selectedColor);
    state.focusRingColor = toVec4(focusRingColor);
    state.hullColor = toVec4(hullColor);
    scheduleDraw();
  }, [
    nodeCount,
    drawnEdgeCount,
    drawnHullCount,
    dimmed,
    selectedColor,
    focusRingColor,
    hullColor,
    scheduleDraw,
  ]);

  /**
   * Rebuilt only when position, radius, or count change — that is, on layout
   * updates, not per frame and not per pointer event.
   */
  const pickIndex = React.useMemo(
    () => buildPickIndex(positions, radii, nodeCount),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [positions, radii, nodeCount, revision]
  );

  const lastPickRef = React.useRef<number | null>(null);
  const onPickRef = React.useRef(onPick);
  const onPickRangeRef = React.useRef(onPickRange);
  React.useEffect(() => {
    onPickRef.current = onPick;
    onPickRangeRef.current = onPickRange;
  }, [onPick, onPickRange]);

  // Brush rectangle in CSS pixels relative to the canvas, or null when idle.
  const [brush, setBrush] = React.useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);
  const brushingRef = React.useRef(false);

  const pointerToLayout = React.useCallback((event: React.PointerEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    // The camera on screen, not the destination — mid-flight they differ.
    return toLayout(
      shownTransformRef.current,
      event.clientX - bounds.left,
      event.clientY - bounds.top
    );
  }, []);

  const pointerToCanvas = React.useCallback((event: React.PointerEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    return [event.clientX - bounds.left, event.clientY - bounds.top] as const;
  }, []);

  const handlePointerMove = React.useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (brushingRef.current) {
        const point = pointerToCanvas(event);
        if (point) {
          setBrush((previous) =>
            previous ? { ...previous, x1: point[0], y1: point[1] } : previous
          );
        }
        return;
      }
      if (!pickingEnabled || !onPickRef.current) return;
      const point = pointerToLayout(event);
      if (!point) return;
      const hit = pickPoint(pickIndex, point[0], point[1]);
      // Only report transitions, so a hover held over one node is one call.
      if (hit === lastPickRef.current) return;
      lastPickRef.current = hit;
      onPickRef.current(hit, event);
    },
    [pickingEnabled, pickIndex, pointerToLayout, pointerToCanvas]
  );

  const handlePointerUp = React.useCallback(() => {
    if (!brushingRef.current) return;
    brushingRef.current = false;
    const rect = brush;
    setBrush(null);
    // Pointer capture releases itself on pointerup and pointercancel, so
    // there is nothing to undo here.
    if (!rect) return;

    // A drag this short is a click, not a brush.
    if (Math.abs(rect.x1 - rect.x0) < 3 && Math.abs(rect.y1 - rect.y0) < 3) {
      return;
    }
    const start = toLayout(transform, rect.x0, rect.y0);
    const end = toLayout(transform, rect.x1, rect.y1);
    onPickRangeRef.current?.(
      pickRange(pickIndex, start[0], start[1], end[0], end[1])
    );
  }, [brush, pickIndex, transform]);

  const handlePointerLeave = React.useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (lastPickRef.current === null) return;
      lastPickRef.current = null;
      onPickRef.current?.(null, event);
    },
    []
  );

  const handlePointerDown = React.useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (!pickingEnabled) return;
      const point = pointerToLayout(event);
      if (!point) return;
      if (onPickRef.current) {
        const hit = pickPoint(pickIndex, point[0], point[1]);
        lastPickRef.current = hit;
        onPickRef.current(hit, event);
      }

      if (onPickRangeRef.current && event.button === 0) {
        const canvasPoint = pointerToCanvas(event);
        if (canvasPoint) {
          brushingRef.current = true;
          setBrush({
            x0: canvasPoint[0],
            y0: canvasPoint[1],
            x1: canvasPoint[0],
            y1: canvasPoint[1],
          });
          event.currentTarget.setPointerCapture(event.pointerId);
        }
      }
    },
    [pickingEnabled, pickIndex, pointerToLayout, pointerToCanvas]
  );

  return (
    <div
      ref={containerRef}
      data-slot="unit-canvas"
      className={cn("relative h-full w-full overflow-hidden", className)}
      {...props}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 block"
        role="img"
        aria-label={ariaLabel}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />
      {/*
        Labels and the brush rectangle stay in SVG over the regl canvas — the
        hybrid stack the ADR calls for. `pointer-events: none` keeps the canvas
        underneath receiving everything.
      */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full text-muted-foreground"
        aria-hidden="true"
      >
        <g ref={labelGroupRef}>
          {labels?.map((label, i) => (
            <text
              key={`${label.text}-${i}`}
              x={label.x * targetK + targetX}
              y={label.y * targetK + targetY}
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
      {failed ? (
        <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-muted-foreground">
          This visualization needs WebGL, which is unavailable in this browser.
        </p>
      ) : null}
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
