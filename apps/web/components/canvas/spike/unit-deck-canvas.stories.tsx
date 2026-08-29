import * as React from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { UnitDeckCanvas } from "@/components/canvas/spike/unit-deck-canvas";
import { UnitCanvas } from "@/components/canvas/unit-canvas";
import { UnitHullShape, UnitNodeState } from "@/components/canvas/types";
import { useCamera } from "@/components/canvas/use-camera";

/**
 * SPIKE — the same mock data through both renderers, for comparison.
 *
 * Duplicated from unit-canvas.stories.tsx rather than shared, so the spike can
 * be deleted in one piece.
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
  ];
  const columns = Math.ceil(Math.sqrt(clusterCount));
  const rows = Math.ceil(clusterCount / columns);
  const cellWidth = 900 / columns;
  const cellHeight = 620 / rows;
  const clusterRadius = Math.min(cellWidth, cellHeight) / 2 - 12;
  let seed = 0x2f6e2b1;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 0xffffffff;
    return seed / 0xffffffff;
  };
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const perCluster = Math.ceil(nodeCount / clusterCount);

  for (let i = 0; i < nodeCount; i += 1) {
    const cluster = Math.min(clusterCount - 1, Math.floor(i / perCluster));
    const within = i - cluster * perCluster;
    const cx = 40 + (cluster % columns) * cellWidth + cellWidth / 2;
    const cy = 40 + Math.floor(cluster / columns) * cellHeight + cellHeight / 2;
    const spiral = Math.sqrt(within / perCluster) * clusterRadius;
    const angle = within * goldenAngle;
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
    hullShapes[c] = c % 2 === 1 ? UnitHullShape.rect : UnitHullShape.circle;
    hullSizes[c * 2] = (clusterRadius + 14) * 2;
    hullSizes[c * 2 + 1] = (clusterRadius + 14) * 2;
  }
  return { positions, radii, colors, hullPositions, hullSizes, hullShapes };
}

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
  for (let i = 0; i < nodeCount; i += 8) {
    const cluster = Math.floor(i / perCluster);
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

function mockStates(nodeCount: number) {
  const states = new Uint8Array(nodeCount);
  for (let i = 0; i < nodeCount; i += 1) {
    if (i % 37 === 0) states[i] |= UnitNodeState.selected;
    else if (i % 11 === 0) states[i] |= UnitNodeState.linked;
  }
  states[Math.floor(nodeCount / 2)] =
    UnitNodeState.focused | UnitNodeState.selected;
  return states;
}

const NODE_COUNT = 12000;
const base = mockUnits(NODE_COUNT, 6);
const topology = mockEdges(NODE_COUNT, 6);
const states = mockStates(NODE_COUNT);

const meta = {
  title: "Canvas/Spike deck.gl",
  parameters: { layout: "padded" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Real components rather than hooks inlined into `render` — Storybook calls a
 * render function outside a component boundary, and state updates from inside
 * one do not reliably re-render.
 */
function Comparison() {
  const { transform, panReady, containerProps } = useCamera();
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium">regl</p>
      <div
        {...containerProps}
        className="relative h-[420px] w-full rounded-lg border bg-background"
      >
        <UnitCanvas
          positions={base.positions}
          radii={base.radii}
          colors={base.colors}
          states={states}
          edges={topology.edges}
          edgeWeights={topology.edgeWeights}
          hullPositions={base.hullPositions}
          hullSizes={base.hullSizes}
          hullShapes={base.hullShapes}
          transform={transform}
          pickingEnabled={!panReady}
        />
      </div>
      <p className="text-sm font-medium">deck.gl</p>
      <div className="relative h-[420px] w-full overflow-hidden rounded-lg border bg-background">
        <UnitDeckCanvas
          positions={base.positions}
          radii={base.radii}
          colors={base.colors}
          states={states}
          edges={topology.edges}
          edgeWeights={topology.edgeWeights}
          hullPositions={base.hullPositions}
          hullSizes={base.hullSizes}
          hullShapes={base.hullShapes}
        />
      </div>
    </div>
  );
}

/** Both renderers, same data, stacked so the paint order can be diffed. */
export const SideBySide: Story = { render: () => <Comparison /> };

function DeckTween() {
  const [layout, setLayout] = React.useState(0);
  const layouts = React.useMemo(
    () => [mockUnits(NODE_COUNT, 6), mockUnits(NODE_COUNT, 3)],
    []
  );
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setLayout((v) => (v === 0 ? 1 : 0))}
        className="w-fit rounded-md border px-3 py-1 text-sm hover:bg-accent"
      >
        Switch layout (now {layout === 0 ? "6 clusters" : "3 clusters"})
      </button>
      <div className="relative h-[600px] w-full overflow-hidden rounded-lg border bg-background">
        <UnitDeckCanvas
          positions={layouts[layout].positions}
          radii={layouts[layout].radii}
          colors={layouts[layout].colors}
          transitionDuration={1000}
        />
      </div>
    </div>
  );
}

/** Layout switch through deck.gl's own attribute transitions. */
export const DeckTransition: Story = { render: () => <DeckTween /> };
