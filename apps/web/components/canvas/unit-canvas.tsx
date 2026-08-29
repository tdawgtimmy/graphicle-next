"use client";

import * as React from "react";
import createREGL from "regl";

import { cn } from "@/lib/utils";

/**
 * Per-node render state, as bit flags packed into one `Uint8`.
 *
 * These collapse docplot's four separate `bitVector` layers (brushed/focused,
 * selected, linked, plain) into the single node-indexed attribute described in
 * `notes/decisions/unit-canvas.md`. Deriving the flags — deciding what is
 * selected or linked — belongs to the caller; the canvas only draws them.
 *
 * They combine: a node that is both `focused` and `selected` draws with the
 * focus ring *and* the selected fill.
 */
const UnitNodeState = {
  /** Nothing applies — the node draws in its own colour. */
  plain: 0,
  /** Part of the current selection. Draws in `selectedColor`. */
  selected: 1,
  /** Connected to the selection. Draws in its own colour, above `selected`. */
  linked: 2,
  /** Hovered or otherwise brought forward. Gains a ring and a minimum radius. */
  focused: 4,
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

/** An RGBA colour, each channel 0–255 — the same convention as `colors`. */
type UnitCanvasColor = readonly [number, number, number, number];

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
  /** Camera transform. Defaults to the identity (layout units are CSS pixels). */
  transform?: UnitCanvasTransform;
  /**
   * Bump to force a re-upload of every buffer. Only needed when a typed array
   * is mutated in place — passing a new array is detected on its own.
   */
  revision?: number;
  /** Overrides `window.devicePixelRatio` for the backing framebuffer. */
  pixelRatio?: number;
  /** Fill for nodes flagged `selected`. */
  selectedColor?: UnitCanvasColor;
  /** Ring drawn around nodes flagged `focused`. */
  focusRingColor?: UnitCanvasColor;
  /** Called if a WebGL context could not be created, or regl failed to start. */
  onError?: (error: unknown) => void;
};

/** Fill for selected nodes — docplot's `SELECTED_FILL`. */
const SELECTED_COLOR: UnitCanvasColor = [0x19, 0x88, 0xff, 0xff];
/** Ring around focused nodes — docplot strokes these white. */
const FOCUS_RING_COLOR: UnitCanvasColor = [0xff, 0xff, 0xff, 0xff];
/** Opacity of plain nodes when nothing else is highlighted. */
const PLAIN_ALPHA = 0.9;
/** Opacity of plain nodes once anything is selected, linked, or focused. */
const DIMMED_ALPHA = 0.35;
/** Focused nodes never draw smaller than this, in CSS pixels. */
const FOCUS_MIN_RADIUS = 8;
/** Focus ring thickness, in CSS pixels. */
const FOCUS_RING_WIDTH = 3;

const IDENTITY_TRANSFORM: UnitCanvasTransform = { x: 0, y: 0, k: 1 };

/** Unit quad corners, drawn as a triangle strip. */
const QUAD_CORNERS = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);

const VERTEX_SHADER = `
precision highp float;

attribute vec2 corner;
attribute vec2 position;
attribute float radius;
attribute vec4 color;
attribute float state;

uniform vec2 resolution;
uniform vec3 camera;
uniform vec4 selectedColor;
uniform float plainAlpha;
uniform float focusMinRadius;
uniform float focusRingWidth;

varying vec4 vColor;
varying vec2 vOffset;
varying float vFillRadius;
varying float vRingOuter;

void main() {
  float k = camera.z;

  // WebGL1 has no integer bitwise ops, so unpack the state byte arithmetically.
  float selected = mod(state, 2.0);
  float linked = mod(floor(state / 2.0), 2.0);
  float focused = mod(floor(state / 4.0), 2.0);

  // Bucket precedence matches docplot's splitPoints (focused > selected >
  // linked > plain). The bucket index doubles as paint order, which is the
  // order docplot draws those buckets in (plain, selected, linked, focused).
  float bucket = focused > 0.5
    ? 3.0
    : (selected > 0.5 ? 1.0 : (linked > 0.5 ? 2.0 : 0.0));

  float fillRadius = radius * k;
  float ringOuter = 0.0;
  if (focused > 0.5) {
    fillRadius = max(focusMinRadius, fillRadius);
    // docplot strokes focused points at lineWidth max(3 / k, 1) in layout
    // units, centered on the circle, so half the stroke shows outside the fill.
    ringOuter = max(focusRingWidth, k) * 0.5;
  }

  vec4 fill = selected > 0.5 ? selectedColor : color;
  vColor = vec4(fill.rgb, fill.a * (bucket > 0.5 ? 1.0 : plainAlpha));
  vFillRadius = fillRadius;
  vRingOuter = ringOuter;

  // 1.5px of slack keeps the antialiased edge inside the quad.
  vOffset = corner * (fillRadius + ringOuter + 1.5);

  vec2 pixel = position * k + camera.xy + vOffset;
  vec2 clip = vec2(
    (pixel.x / resolution.x) * 2.0 - 1.0,
    1.0 - (pixel.y / resolution.y) * 2.0
  );

  // Layering is done with depth rather than four CPU-partitioned passes: a
  // nearer bucket wins the depth test, so a focused node is never painted over
  // by a plain one whatever order the instances arrive in.
  gl_Position = vec4(clip, 0.9 - bucket * 0.2, 1.0);
}
`;

const FRAGMENT_SHADER = `
precision highp float;

uniform vec4 focusRingColor;
uniform float feather;

varying vec4 vColor;
varying vec2 vOffset;
varying float vFillRadius;
varying float vRingOuter;

void main() {
  float d = length(vOffset);
  float outer = vFillRadius + vRingOuter;

  float fill = 1.0 - smoothstep(vFillRadius - feather, vFillRadius + feather, d);
  float coverage = 1.0 - smoothstep(outer - feather, outer + feather, d);

  // Outside the fill but inside the ring is ring colour; with no ring,
  // ringOuter is 0, the annulus is empty, and the fill keeps its own colour.
  vec4 base = mix(vColor, focusRingColor, step(0.001, vRingOuter) * (1.0 - fill));

  float alpha = base.a * coverage;
  // Discarding rather than writing a transparent fragment keeps the quad's
  // empty corners out of the depth buffer.
  if (alpha < 0.002) discard;

  // Premultiplied, to match the blend func and the canvas' own compositing.
  gl_FragColor = vec4(base.rgb * alpha, alpha);
}
`;

type Regl = ReturnType<typeof createREGL>;
type ReglBuffer = ReturnType<Regl["buffer"]>;

type DrawProps = {
  instances: number;
  resolution: [number, number];
  camera: [number, number, number];
  plainAlpha: number;
  selectedColor: [number, number, number, number];
  focusRingColor: [number, number, number, number];
  feather: number;
};

type Buffers = {
  corner: ReglBuffer;
  position: ReglBuffer;
  radius: ReglBuffer;
  color: ReglBuffer;
  state: ReglBuffer;
};

/** 0–255 RGBA to the 0–1 vec4 the shaders want. */
function toVec4(color: UnitCanvasColor): [number, number, number, number] {
  return [color[0] / 255, color[1] / 255, color[2] / 255, color[3] / 255];
}

/**
 * Renders unit nodes with regl.
 *
 * This is a presentational component (see
 * `notes/adr/0001-adopt-regl-for-webgl-rendering.md`): it takes already-computed
 * typed arrays and a camera transform, and issues one instanced draw call. It
 * does not fetch data, run layout, or derive selection state.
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
  transform = IDENTITY_TRANSFORM,
  revision = 0,
  pixelRatio,
  selectedColor = SELECTED_COLOR,
  focusRingColor = FOCUS_RING_COLOR,
  onError,
  "aria-label": ariaLabel = "Unit visualization",
  ...props
}: UnitCanvasProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  const reglRef = React.useRef<Regl | null>(null);
  const buffersRef = React.useRef<Buffers | null>(null);
  const drawRef = React.useRef<((props: DrawProps) => void) | null>(null);
  const frameRef = React.useRef<number | null>(null);
  const sizeRef = React.useRef({ width: 0, height: 0, pixelRatio: 1 });
  const drawPropsRef = React.useRef<Omit<DrawProps, "resolution" | "feather">>({
    instances: 0,
    camera: [0, 0, 1],
    plainAlpha: PLAIN_ALPHA,
    selectedColor: toVec4(SELECTED_COLOR),
    focusRingColor: toVec4(FOCUS_RING_COLOR),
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

  // The attribute is always bound, so stand in for an absent `states` prop
  // rather than branching the draw command on it.
  const stateData = React.useMemo(
    () => states ?? new Uint8Array(nodeCount),
    [states, nodeCount]
  );

  // docplot dims the plain layer whenever anything else stands out
  // (`haveMods`). It is a pure function of what is being drawn, so it is
  // derived here rather than asked of the caller.
  const plainAlpha = React.useMemo(() => {
    for (let i = 0; i < nodeCount; i += 1) {
      if (stateData[i] !== UnitNodeState.plain) return DIMMED_ALPHA;
    }
    return PLAIN_ALPHA;
    // `revision` covers in-place mutation of the same array.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateData, nodeCount, revision]);

  const draw = React.useCallback(() => {
    const regl = reglRef.current;
    const drawNodes = drawRef.current;
    const { width, height } = sizeRef.current;
    if (!regl || !drawNodes || width === 0 || height === 0) return;

    // We own canvas sizing, so poll to let regl pick the new drawing buffer up.
    regl.poll();
    regl.clear({ color: [0, 0, 0, 0], depth: 1 });

    const params = drawPropsRef.current;
    if (params.instances === 0) return;

    drawNodes({
      ...params,
      resolution: [width, height],
      feather: 1 / sizeRef.current.pixelRatio,
    });
  }, []);

  const scheduleDraw = React.useCallback(() => {
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      draw();
    });
  }, [draw]);

  // Create the regl context, its buffers, and the draw command.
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
    const buffers: Buffers = {
      corner: regl.buffer({ data: QUAD_CORNERS, type: "float" }),
      position: regl.buffer({ type: "float", usage: "dynamic", length: 0 }),
      radius: regl.buffer({ type: "float", usage: "dynamic", length: 0 }),
      color: regl.buffer({ type: "uint8", usage: "dynamic", length: 0 }),
      state: regl.buffer({ type: "uint8", usage: "dynamic", length: 0 }),
    };

    const drawNodes = regl<
      Record<string, unknown>,
      Record<string, unknown>,
      DrawProps
    >({
      vert: VERTEX_SHADER,
      frag: FRAGMENT_SHADER,
      attributes: {
        corner: { buffer: buffers.corner, size: 2, type: "float" },
        position: {
          buffer: buffers.position,
          size: 2,
          type: "float",
          divisor: 1,
        },
        radius: {
          buffer: buffers.radius,
          size: 1,
          type: "float",
          divisor: 1,
        },
        color: {
          buffer: buffers.color,
          size: 4,
          type: "uint8",
          normalized: true,
          divisor: 1,
        },
        state: {
          buffer: buffers.state,
          size: 1,
          type: "uint8",
          divisor: 1,
        },
      },
      uniforms: {
        resolution: regl.prop<DrawProps, "resolution">("resolution"),
        camera: regl.prop<DrawProps, "camera">("camera"),
        selectedColor: regl.prop<DrawProps, "selectedColor">("selectedColor"),
        focusRingColor: regl.prop<DrawProps, "focusRingColor">(
          "focusRingColor"
        ),
        plainAlpha: regl.prop<DrawProps, "plainAlpha">("plainAlpha"),
        feather: regl.prop<DrawProps, "feather">("feather"),
        focusMinRadius: FOCUS_MIN_RADIUS,
        focusRingWidth: FOCUS_RING_WIDTH,
      },
      primitive: "triangle strip",
      count: 4,
      instances: regl.prop<DrawProps, "instances">("instances"),
      depth: { enable: true, mask: true, func: "lequal" },
      blend: {
        enable: true,
        func: {
          srcRGB: "one",
          srcAlpha: "one",
          dstRGB: "one minus src alpha",
          dstAlpha: "one minus src alpha",
        },
      },
    });

    reglRef.current = regl;
    buffersRef.current = buffers;
    drawRef.current = drawNodes as unknown as (props: DrawProps) => void;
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
      drawRef.current = null;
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

  // Everything that only feeds uniforms or the instance count — no re-upload.
  React.useEffect(() => {
    drawPropsRef.current = {
      instances: nodeCount,
      camera: [transform.x, transform.y, transform.k],
      plainAlpha,
      selectedColor: toVec4(selectedColor),
      focusRingColor: toVec4(focusRingColor),
    };
    scheduleDraw();
  }, [
    nodeCount,
    transform.x,
    transform.y,
    transform.k,
    plainAlpha,
    selectedColor,
    focusRingColor,
    scheduleDraw,
  ]);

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
      />
      {failed ? (
        <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-muted-foreground">
          This visualization needs WebGL, which is unavailable in this browser.
        </p>
      ) : null}
    </div>
  );
}

export { UnitCanvas, UnitNodeState };
export type { UnitCanvasProps, UnitCanvasTransform, UnitCanvasColor };
