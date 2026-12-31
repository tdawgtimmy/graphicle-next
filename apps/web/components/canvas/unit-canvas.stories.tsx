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
 * Stand-in layout until there is a real one. Clusters sit on a grid, each
 * filled with a phyllotaxis spiral, which is close to the shape docplot's
 * circle packing produces.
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

  // Seeded, so every reload lays out the same nodes.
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
    // Alternate shapes, so a story covers both hull layers.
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
 * Mock topology: one link from every `stride`-th node to another node in its
 * own cluster. Any denser and the clusters read as solid discs.
 */
function mockEdges(nodeCount: number, clusterCount: number, stride = 8) {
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
    if (i % stride !== 0) continue;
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

/** Scatters selected and linked flags, and focuses one node. */
function mockStates(nodeCount: number) {
  const states = new Uint8Array(nodeCount);
  for (let i = 0; i < nodeCount; i += 1) {
    if (i % 37 === 0) states[i] |= UnitNodeState.selected;
    else if (i % 11 === 0) states[i] |= UnitNodeState.linked;
  }
  // One node is both focused and selected, which is its own paint bucket.
  states[Math.floor(nodeCount / 2)] =
    UnitNodeState.focused | UnitNodeState.selected;
  return states;
}

const NODE_COUNT = 12000;
const base = mockUnits(NODE_COUNT, 6);

/** 90 nodes to a cluster instead of 2000, over the same grid. */
const SPARSE_NODE_COUNT = 540;
const sparse = mockUnits(SPARSE_NODE_COUNT, 6);

/** One label below each cluster hull. */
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

/** Wires `useCamera` to the canvas, which is what makes a story pannable. */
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

/**
 * Nodes, edges, and cluster hulls, drawn from typed arrays it does not compute.
 * The camera is a prop; `useCamera` drives it from gestures.
 */
const meta = {
  title: "Canvas/UnitCanvas",
  component: UnitCanvas,
  // These draw with WebGL, which crashes the headless test browser at random,
  // so they are left out of the test run. They still render in Storybook.
  tags: ["autodocs", "!test"],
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
    // RGBA tuples, not the CSS colour strings the controls addon infers from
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

/** Nodes only, all of them plain. Hold space and drag to pan, scroll to zoom. */
export const Default: Story = {};

/**
 * Selected, linked, and focused nodes. Everything unflagged drops to 35%
 * opacity.
 */
export const WithNodeStates: Story = {
  args: {
    states: mockStates(NODE_COUNT),
  },
};

/**
 * The focused node is also selected, so it takes the selection fill and keeps
 * the ring.
 */
export const Zoomed: Story = {
  args: {
    states: mockStates(NODE_COUNT),
  },
  render: (args) => (
    <PannableUnitCanvas {...args} initialTransform={FOCUSED_NODE_CAMERA} />
  ),
};

/** `count` draws only a prefix of the buffers. */
export const PartialCount: Story = {
  args: {
    count: 3000,
  },
};

/** 150k nodes, eight clusters. */
export const Dense: Story = {
  args: (() => {
    // Only the canvas props: mockUnits also returns cluster metadata, which
    // would land on the root element as unknown attributes.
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
 * Each edge is a gradient between its endpoints, widened by its weight. Far
 * fewer nodes here than the other stories, so single links stay visible.
 */
export const WithEdges: Story = {
  args: {
    positions: sparse.positions,
    radii: sparse.radii,
    colors: sparse.colors,
    ...mockEdges(SPARSE_NODE_COUNT, 6, 3),
  },
};

/**
 * `hullShapes` picks a circle or a rectangle per hull; this alternates them.
 */
export const WithHulls: Story = {
  args: {
    hullPositions: base.hullPositions,
    hullSizes: base.hullSizes,
    hullShapes: base.hullShapes,
  },
};

/** Hulls, edges, nodes, and states together, in paint order. */
export const FullStack: Story = {
  args: {
    ...mockEdges(NODE_COUNT, 6),
    hullPositions: base.hullPositions,
    hullSizes: base.hullSizes,
    hullShapes: base.hullShapes,
    states: mockStates(NODE_COUNT),
  },
};

/** Story-local hover state. `pickingEnabled` is the inverse of `panReady`. */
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

/** Hover to focus a node. Hold space and picking stops until you let go. */
export const Picking: Story = {
  render: (args) => <PickableUnitCanvas {...args} />,
};

/**
 * Story-local selection. `onPickRange` fires during the drag, not only on
 * release.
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

/** Sets `transform` from a button instead of a gesture. */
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
 * Two layouts over the same nodes in the same order. Index `i` must be the same
 * node in both.
 */
function TweenedUnitCanvas(props: React.ComponentProps<typeof UnitCanvas>) {
  const [layout, setLayout] = React.useState(0);
  const [palette, setPalette] = React.useState(0);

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

/** Switch the layout, then recolour before it settles. */
export const AttributeTransition: Story = {
  render: (args) => <TweenedUnitCanvas {...args} />,
};
