import * as React from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { useCamera } from "@/components/canvas/use-camera";
import {
  UnitCanvas,
  UnitHullShape,
  UnitNodeState,
  type UnitCanvasTransform,
} from "@/components/canvas/unit-canvas";

/**
 * Mock layout, standing in for whatever eventually computes one. Clusters are
 * laid out on a grid and each is filled with a phyllotaxis spiral, which is
 * roughly the shape docplot's circle packing produces.
 */
function mockUnits(nodeCount: number, clusterCount: number) {
  const positions = new Float32Array(nodeCount * 2);
  const radii = new Float32Array(nodeCount);
  const colors = new Uint8ClampedArray(nodeCount * 4);

  const palette = [
    [99, 102, 241],
    [236, 72, 153],
    [34, 197, 94],
    [249, 115, 22],
    [14, 165, 233],
    [168, 85, 247],
    [234, 179, 8],
    [239, 68, 68],
  ];

  const columns = Math.ceil(Math.sqrt(clusterCount));
  const rows = Math.ceil(clusterCount / columns);
  const cellWidth = 900 / columns;
  const cellHeight = 620 / rows;
  const clusterRadius = Math.min(cellWidth, cellHeight) / 2 - 12;

  // A cheap deterministic PRNG keeps stories stable across renders.
  let seed = 0x2f6e2b1;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 0xffffffff;
    return seed / 0xffffffff;
  };

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const perCluster = Math.ceil(nodeCount / clusterCount);

  for (let i = 0; i < nodeCount; i += 1) {
    const cluster = Math.min(clusterCount - 1, Math.floor(i / perCluster));
    const withinCluster = i - cluster * perCluster;

    const cx = 40 + (cluster % columns) * cellWidth + cellWidth / 2;
    const cy = 40 + Math.floor(cluster / columns) * cellHeight + cellHeight / 2;

    const spiral = Math.sqrt(withinCluster / perCluster) * clusterRadius;
    const angle = withinCluster * goldenAngle;

    positions[i * 2] = cx + Math.cos(angle) * spiral;
    positions[i * 2 + 1] = cy + Math.sin(angle) * spiral;
    radii[i] = 1.6 + random() * 2.6;

    const [r, g, b] = palette[cluster % palette.length];
    colors[i * 4] = r;
    colors[i * 4 + 1] = g;
    colors[i * 4 + 2] = b;
    colors[i * 4 + 3] = 255;
  }

  const hullPositions = new Float32Array(clusterCount * 2);
  const hullSizes = new Float32Array(clusterCount * 2);
  const hullShapes = new Uint8Array(clusterCount);
  for (let c = 0; c < clusterCount; c += 1) {
    hullPositions[c * 2] = 40 + (c % columns) * cellWidth + cellWidth / 2;
    hullPositions[c * 2 + 1] =
      40 + Math.floor(c / columns) * cellHeight + cellHeight / 2;
    // Alternate shapes so both branches of the hull shader are exercised.
    const grid = c % 2 === 1;
    hullShapes[c] = grid ? UnitHullShape.rect : UnitHullShape.circle;
    // A circle sets width and height to its diameter.
    hullSizes[c * 2] = (clusterRadius + 14) * 2;
    hullSizes[c * 2 + 1] = (clusterRadius + 14) * 2;
  }

  return {
    positions,
    radii,
    colors,
    hullPositions,
    hullSizes,
    hullShapes,
    clusterCount,
    perCluster,
  };
}

/**
 * Mock topology: a sparse ring plus a few chords inside each cluster, so edges
 * are visible without burying the nodes.
 */
function mockEdges(nodeCount: number, clusterCount: number) {
  const perCluster = Math.ceil(nodeCount / clusterCount);
  const sources: number[] = [];
  const targets: number[] = [];
  const weights: number[] = [];

  let seed = 0x9e3779b;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 0xffffffff;
    return seed / 0xffffffff;
  };

  for (let i = 0; i < nodeCount; i += 1) {
    const cluster = Math.floor(i / perCluster);
    // Only every eighth node starts an edge, or the discs turn solid.
    if (i % 8 !== 0) continue;
    const chord = cluster * perCluster + Math.floor(random() * perCluster);
    if (chord >= nodeCount || chord === i) continue;
    sources.push(i);
    targets.push(chord);
    weights.push(random());
  }

  const edges = new Uint32Array(sources.length * 2);
  for (let e = 0; e < sources.length; e += 1) {
    edges[e * 2] = sources[e];
    edges[e * 2 + 1] = targets[e];
  }
  return { edges, edgeWeights: new Float32Array(weights) };
}

/** Marks a scattering of nodes selected, linked, and focused. */
function mockStates(nodeCount: number) {
  const states = new Uint8Array(nodeCount);
  for (let i = 0; i < nodeCount; i += 1) {
    if (i % 37 === 0) states[i] |= UnitNodeState.selected;
    else if (i % 11 === 0) states[i] |= UnitNodeState.linked;
  }
  // One node both focused and selected, to show the two combining.
  states[Math.floor(nodeCount / 2)] =
    UnitNodeState.focused | UnitNodeState.selected;
  return states;
}

const NODE_COUNT = 12000;
const base = mockUnits(NODE_COUNT, 6);

/** One label under each cluster hull, the way docplot's layoutLabels places them. */
const clusterLabels = Array.from({ length: base.clusterCount }, (_, c) => ({
  x: base.hullPositions[c * 2],
  y: base.hullPositions[c * 2 + 1] + base.hullSizes[c * 2 + 1] / 2 + 6,
  text: `Cluster ${c + 1} (${base.perCluster})`,
}));

/** Puts the focused node (mockUnits places it at 190, 505) on screen at 8x. */
const FOCUSED_NODE_CAMERA: UnitCanvasTransform = {
  x: 623 - 190 * 8,
  y: 319 - 505 * 8,
  k: 8,
};

/** Wires the camera hook up to the canvas, so the transform prop can be driven by hand. */
function PannableUnitCanvas(
  props: React.ComponentProps<typeof UnitCanvas> & {
    initialTransform?: UnitCanvasTransform;
  }
) {
  const { initialTransform, ...rest } = props;
  const { transform, containerProps } = useCamera({
    initial: initialTransform,
  });

  return (
    <div
      {...containerProps}
      className="h-[640px] w-full rounded-lg border bg-background"
    >
      <UnitCanvas {...rest} transform={transform} />
    </div>
  );
}

const meta = {
  title: "Canvas/UnitCanvas",
  component: UnitCanvas,
  parameters: {
    layout: "padded",
  },
  args: {
    positions: base.positions,
    radii: base.radii,
    colors: base.colors,
  },
  argTypes: {
    positions: { control: false },
    radii: { control: false },
    colors: { control: false },
    states: { control: false },
    transform: { control: false },
    edges: { control: false },
    edgeWeights: { control: false },
    edgeStates: { control: false },
    hullPositions: { control: false },
    hullSizes: { control: false },
    hullShapes: { control: false },
    // RGBA tuples, not the CSS colour strings the controls addon assumes from
    // the prop name.
    selectedColor: { control: false },
    focusRingColor: { control: false },
    hullColor: { control: false },
    count: {
      control: { type: "range", min: 0, max: NODE_COUNT, step: 100 },
    },
  },
  render: (args) => <PannableUnitCanvas {...args} />,
} satisfies Meta<typeof UnitCanvas>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Nodes only, every one plain — the ADR's phase-1 baseline. Hold space and drag
 * to pan, scroll to zoom.
 */
export const Default: Story = {};

/**
 * The `states` attribute driving the selected / linked / focused layers that
 * docplot split across four CPU passes. Plain nodes dim to 35% while anything
 * else is highlighted, and the focused node keeps its ring and minimum radius
 * however far you zoom out.
 */
export const WithNodeStates: Story = {
  args: {
    states: mockStates(NODE_COUNT),
  },
};

/**
 * Zoomed onto the one focused node, which is also selected: it takes the
 * selected fill, a white ring, and the 8px minimum radius. Everything around it
 * shows how radii and antialiasing hold up under magnification.
 */
export const Zoomed: Story = {
  args: {
    states: mockStates(NODE_COUNT),
  },
  render: (args) => (
    <PannableUnitCanvas {...args} initialTransform={FOCUSED_NODE_CAMERA} />
  ),
};

/**
 * A prefix of over-allocated buffers, which is how a worker-fed layout would
 * hand data over — capacity stays fixed while the count in use changes.
 */
export const PartialCount: Story = {
  args: {
    count: 3000,
  },
};

/** 150k nodes in a single instanced draw call. */
export const Dense: Story = {
  args: (() => {
    // Only the canvas props — mockUnits also returns cluster metadata, and
    // spreading that whole object lands unknown attributes on the root element.
    const dense = mockUnits(150000, 8);
    return {
      positions: dense.positions,
      radii: dense.radii,
      colors: dense.colors,
      states: mockStates(150000),
    };
  })(),
};

/**
 * Edges as instanced line quads, each a gradient between its endpoints'
 * colours, with width driven by weight. They draw beneath the nodes and fade
 * hard when anything is highlighted, matching docplot's plain-link treatment.
 */
export const WithEdges: Story = {
  args: {
    ...mockEdges(NODE_COUNT, 6),
  },
};

/**
 * Cluster hulls behind everything — circles and rectangles from one draw call,
 * matching docplot's `ctx.arc` and `ctx.fillRect` cluster masks.
 */
export const WithHulls: Story = {
  args: {
    hullPositions: base.hullPositions,
    hullSizes: base.hullSizes,
    hullShapes: base.hullShapes,
  },
};

/** Hulls, edges, nodes, and states together — the full render stack. */
export const FullStack: Story = {
  args: {
    ...mockEdges(NODE_COUNT, 6),
    hullPositions: base.hullPositions,
    hullSizes: base.hullSizes,
    hullShapes: base.hullShapes,
    states: mockStates(NODE_COUNT),
  },
};

/**
 * Hit-testing through the component's quadtree. Hovering focuses the node under
 * the pointer; holding space to pan suspends picking, so the two gestures never
 * fight over the pointer.
 *
 * `states` is reallocated per hover here. That is the idiomatic React shape,
 * and at one byte per node it is cheap. The `revision` escape hatch is for
 * buffers owned *outside* React — a worker client or layout module that reuses
 * its allocations — not for arrays a component holds.
 */
function PickableUnitCanvas(props: React.ComponentProps<typeof UnitCanvas>) {
  const { transform, panReady, containerProps } = useCamera();
  const [states, setStates] = React.useState(() => new Uint8Array(NODE_COUNT));
  const [label, setLabel] = React.useState("none");

  const handlePick = React.useCallback(
    (index: number | null, event: React.PointerEvent) => {
      // onPick already suppresses repeats, so this only runs on a change.
      if (event.type !== "pointermove") return;
      setStates((previous) => {
        const next = new Uint8Array(previous.length);
        if (index !== null) next[index] = UnitNodeState.focused;
        return next;
      });
      setLabel(index === null ? "none" : `node ${index}`);
    },
    []
  );

  return (
    <div className="flex flex-col gap-2">
      <div
        {...containerProps}
        className="h-[600px] w-full rounded-lg border bg-background"
      >
        <UnitCanvas
          {...props}
          transform={transform}
          states={states}
          pickingEnabled={!panReady}
          onPick={handlePick}
        />
      </div>
      <p className="text-sm text-muted-foreground">Hovered: {label}</p>
    </div>
  );
}

/** Hover to focus a node. Hold space to pan, which suspends picking. */
export const Picking: Story = {
  render: (args) => <PickableUnitCanvas {...args} />,
};

/**
 * The SVG layer: cluster labels that hold a constant size on screen, and a
 * dashed brush rectangle. Drag to select by region — the quadtree answers the
 * range query, and the story decides what the selection means.
 */
function BrushableUnitCanvas(props: React.ComponentProps<typeof UnitCanvas>) {
  const { transform, panReady, containerProps } = useCamera();
  const [states, setStates] = React.useState(() => new Uint8Array(NODE_COUNT));
  const [count, setCount] = React.useState(0);

  const handlePickRange = React.useCallback((indices: Uint32Array) => {
    setStates(() => {
      const next = new Uint8Array(NODE_COUNT);
      for (const index of indices) next[index] = UnitNodeState.selected;
      return next;
    });
    setCount(indices.length);
  }, []);

  return (
    <div className="flex flex-col gap-2">
      <div
        {...containerProps}
        className="h-[600px] w-full rounded-lg border bg-background"
      >
        <UnitCanvas
          {...props}
          transform={transform}
          states={states}
          labels={clusterLabels}
          pickingEnabled={!panReady}
          onPickRange={handlePickRange}
        />
      </div>
      <p className="text-sm text-muted-foreground">Selected: {count} nodes</p>
    </div>
  );
}

/** Drag to brush a region. Hold space to pan instead. */
export const LabelsAndBrush: Story = {
  render: (args) => <BrushableUnitCanvas {...args} />,
};

/**
 * Camera moves issued from the UI rather than by dragging — the shape an agent
 * would use. Each button sets `transform` once and the component flies there
 * along a Van Wijk path, so a hop between two distant clusters pulls back,
 * travels, and drops in.
 *
 * Press them in quick succession to interrupt a flight: the spring retargets
 * from wherever it is at whatever speed it is going, rather than restarting.
 */
function FlyToUnitCanvas(props: React.ComponentProps<typeof UnitCanvas>) {
  const [transform, setTransform] = React.useState<UnitCanvasTransform>({
    x: 0,
    y: 0,
    k: 1,
  });

  const flyTo = (cluster: number | null) => {
    if (cluster === null) {
      setTransform({ x: 0, y: 0, k: 1 });
      return;
    }
    // Centre the cluster in a 1246 x 600 viewport at 4x.
    const k = 4;
    setTransform({
      x: 623 - base.hullPositions[cluster * 2] * k,
      y: 300 - base.hullPositions[cluster * 2 + 1] * k,
      k,
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: base.clusterCount }, (_, c) => (
          <button
            key={c}
            type="button"
            onClick={() => flyTo(c)}
            className="rounded-md border px-3 py-1 text-sm hover:bg-accent"
          >
            Cluster {c + 1}
          </button>
        ))}
        <button
          type="button"
          onClick={() => flyTo(null)}
          className="rounded-md border px-3 py-1 text-sm hover:bg-accent"
        >
          Reset
        </button>
      </div>
      <div className="h-[600px] w-full rounded-lg border bg-background">
        <UnitCanvas
          {...props}
          transform={transform}
          transition={1100}
          labels={clusterLabels}
        />
      </div>
    </div>
  );
}

/** Click a cluster to fly to it. Interrupt a flight to see it retarget. */
export const CameraTransition: Story = {
  render: (args) => <FlyToUnitCanvas {...args} />,
};

/**
 * Layout, size, and colour transitions, mixed on the GPU. Switching the layout
 * changes only a `t` uniform per frame — the position buffers are uploaded once
 * per change, not once per frame.
 *
 * Each channel has its own spring, so recolouring does not drag the layout
 * along. Switch layouts mid-flight to see it retarget from where the nodes
 * actually are rather than snapping back to the start.
 */
function TweenedUnitCanvas(props: React.ComponentProps<typeof UnitCanvas>) {
  const [layout, setLayout] = React.useState(0);
  const [palette, setPalette] = React.useState(0);

  // Two layouts over the same node set, so index i is the same node in both —
  // the identity guarantee the component cannot check for itself.
  const layouts = React.useMemo(
    () => [mockUnits(NODE_COUNT, 6), mockUnits(NODE_COUNT, 3)],
    []
  );
  const palettes = React.useMemo(() => {
    const shifted = new Uint8ClampedArray(layouts[0].colors);
    for (let i = 0; i < NODE_COUNT; i += 1) {
      shifted[i * 4] = layouts[0].colors[i * 4 + 2];
      shifted[i * 4 + 1] = layouts[0].colors[i * 4];
      shifted[i * 4 + 2] = layouts[0].colors[i * 4 + 1];
    }
    return [layouts[0].colors, shifted];
  }, [layouts]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setLayout((v) => (v === 0 ? 1 : 0))}
          className="rounded-md border px-3 py-1 text-sm hover:bg-accent"
        >
          Switch layout
        </button>
        <button
          type="button"
          onClick={() => setPalette((v) => (v === 0 ? 1 : 0))}
          className="rounded-md border px-3 py-1 text-sm hover:bg-accent"
        >
          Recolour
        </button>
      </div>
      <div className="h-[600px] w-full rounded-lg border bg-background">
        <UnitCanvas
          {...props}
          positions={layouts[layout].positions}
          radii={layouts[layout].radii}
          colors={palettes[palette]}
          transition={1000}
        />
      </div>
    </div>
  );
}

/** Switch layout or recolour to see each channel animate on its own clock. */
export const AttributeTransition: Story = {
  render: (args) => <TweenedUnitCanvas {...args} />,
};
