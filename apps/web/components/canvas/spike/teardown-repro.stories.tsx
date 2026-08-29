import * as React from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { DataFilterExtension } from "@deck.gl/extensions";
import { OrthographicView } from "@deck.gl/core";
import { ScatterplotLayer } from "@deck.gl/layers";
import DeckGL from "@deck.gl/react";

import { UnitDeckCanvas } from "@/components/canvas/spike/unit-deck-canvas";

/**
 * SPIKE — isolates the "finalization of ScatterplotLayer: Cannot read
 * properties of undefined (reading 'destroy')" seen on unmount, one factor at
 * a time. Errors are captured on the page so a variant can be judged without
 * reading the console.
 */
const N = 2000;
const positions = new Float32Array(N * 3);
const radii = new Float32Array(N);
const buckets = new Float32Array(N);
for (let i = 0; i < N; i += 1) {
  positions[i * 3] = (i % 50) * 12;
  positions[i * 3 + 1] = Math.floor(i / 50) * 12;
  radii[i] = 3;
  buckets[i] = 0;
}

const VIEW = new OrthographicView({ id: "repro", flipY: true });
const SHARED = [new DataFilterExtension({ filterSize: 1 })];

type Variant =
  | "plain"
  | "own-extension"
  | "shared-extension"
  | "transitions"
  | "spike-component";

/** The spike's own data, so the real 9-layer configuration can be torn down. */
const spikeColors = new Uint8ClampedArray(N * 4);
for (let i = 0; i < N; i += 1) {
  spikeColors[i * 4] = 90;
  spikeColors[i * 4 + 1] = 120;
  spikeColors[i * 4 + 2] = 240;
  spikeColors[i * 4 + 3] = 255;
}
const spikePositions = new Float32Array(N * 2);
for (let i = 0; i < N; i += 1) {
  spikePositions[i * 2] = positions[i * 3];
  spikePositions[i * 2 + 1] = positions[i * 3 + 1];
}

function makeLayers(variant: Variant) {
  const data = {
    length: N,
    attributes: {
      getPosition: { value: positions, size: 3 },
      getRadius: { value: radii, size: 1 },
      getFilterValue: { value: buckets, size: 1 },
    },
  };
  const common = {
    data,
    radiusUnits: "common" as const,
    getFillColor: [90, 120, 240, 255] as [number, number, number, number],
  };
  switch (variant) {
    case "plain":
      return [new ScatterplotLayer({ ...common, id: "a" })];
    case "own-extension":
      return [
        new ScatterplotLayer({
          ...common,
          id: "a",
          extensions: [new DataFilterExtension({ filterSize: 1 })],
          filterRange: [0, 0] as [number, number],
        }),
      ];
    case "shared-extension":
      return [0, 1, 2].map(
        (i) =>
          new ScatterplotLayer({
            ...common,
            id: `a${i}`,
            extensions: SHARED,
            filterRange: [i, i] as [number, number],
          })
      );
    case "transitions":
      return [
        new ScatterplotLayer({
          ...common,
          id: "a",
          transitions: { getPosition: 500, getRadius: 500 },
        }),
      ];
  }
}

function Repro() {
  const [variant, setVariant] = React.useState<Variant>("plain");
  const [mounted, setMounted] = React.useState(true);
  const [errors, setErrors] = React.useState<string[]>([]);

  React.useEffect(() => {
    const original = console.error;
    console.error = (...args: unknown[]) => {
      const text = args
        .map((a) =>
          a instanceof Error ? a.message : typeof a === "string" ? a : ""
        )
        .join(" ");
      if (text.includes("destroy") || text.includes("finalization")) {
        setErrors((prev) => [...prev, text.slice(0, 120)]);
      }
      original(...args);
    };
    return () => {
      console.error = original;
    };
  }, []);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            "plain",
            "own-extension",
            "shared-extension",
            "transitions",
            "spike-component",
          ] as const
        ).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => {
              setErrors([]);
              setVariant(v);
              setMounted(true);
            }}
            className={`rounded-md border px-3 py-1 text-sm ${v === variant ? "bg-accent" : ""}`}
          >
            {v}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setMounted((m) => !m)}
          className="rounded-md border px-3 py-1 text-sm font-medium"
        >
          {mounted ? "Unmount" : "Mount"}
        </button>
      </div>
      <p className="text-sm" data-testid="verdict">
        {variant} / {mounted ? "mounted" : "unmounted"} / errors:{" "}
        {errors.length}
      </p>
      <div className="relative h-[300px] w-full overflow-hidden rounded-lg border">
        {mounted && variant === "spike-component" ? (
          <UnitDeckCanvas
            positions={spikePositions}
            radii={radii}
            colors={spikeColors}
          />
        ) : null}
        {mounted && variant !== "spike-component" ? (
          <DeckGL
            key={variant}
            views={VIEW}
            layers={makeLayers(variant)}
            initialViewState={{ target: [300, 240, 0], zoom: 0 }}
            controller={false}
            deviceProps={{ debug: false, debugGPUTime: false }}
            style={{
              position: "absolute",
              top: "0",
              left: "0",
              right: "0",
              bottom: "0",
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

const meta = {
  title: "Canvas/Spike deck.gl teardown",
  parameters: { layout: "padded" },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Teardown: Story = { render: () => <Repro /> };
