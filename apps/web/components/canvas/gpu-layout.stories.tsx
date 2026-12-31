import * as React from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { OrthographicView } from "@deck.gl/core";
import { Buffer } from "@luma.gl/core";
import type { Device } from "@luma.gl/core";
import { ScatterplotLayer } from "@deck.gl/layers";
import DeckGL from "@deck.gl/react";
import { BufferTransform } from "@luma.gl/engine";

/**
 * Reference implementation of the GPU layout path, kept as the starting point
 * for the layout work rather than as a test of the unit canvas.
 *
 * The "layout" is deliberately trivial — each node relaxes toward a target with
 * a swirl, iterated on the GPU. What it establishes is the plumbing: a compute
 * pass writing a buffer, ping-ponged between two allocations, with a layer
 * bound straight to the current one and no readback to the CPU.
 */
const N = 20000;

const RELAX_VS = `#version 300 es
precision highp float;

in vec3 positionIn;
in vec3 target;

out vec3 positionOut;

void main() {
  vec2 p = positionIn.xy;
  vec2 t = target.xy;

  // Relax toward the target...
  vec2 next = mix(p, t, 0.06);

  // ...with a constant swirl about the centroid. Applied every step it
  // accumulates into visible rotation, which is what shows the feedback loop
  // is genuinely iterating rather than interpolating once.
  vec2 d = next - vec2(450.0, 320.0);
  float r = length(d) + 1e-3;
  float swirl = 0.03 * exp(-r / 300.0);
  next += vec2(-d.y, d.x) * swirl;

  positionOut = vec3(next, 0.0);
  gl_Position = vec4(0.0, 0.0, 0.0, 1.0);
}
`;

const RELAX_FS = `#version 300 es
precision highp float;
out vec4 fragColor;
void main() { fragColor = vec4(0.0); }
`;

function seedArrays() {
  const start = new Float32Array(N * 3);
  const target = new Float32Array(N * 3);
  const colors = new Uint8ClampedArray(N * 4);
  const radii = new Float32Array(N);
  const golden = Math.PI * (3 - Math.sqrt(5));
  let seedValue = 0x5eed;
  const random = () => {
    seedValue = (seedValue * 1664525 + 1013904223) % 0xffffffff;
    return seedValue / 0xffffffff;
  };

  for (let i = 0; i < N; i += 1) {
    start[i * 3] = 450 + (random() - 0.5) * 900;
    start[i * 3 + 1] = 320 + (random() - 0.5) * 620;
    const spiral = Math.sqrt(i / N) * 290;
    const angle = i * golden;
    target[i * 3] = 450 + Math.cos(angle) * spiral;
    target[i * 3 + 1] = 320 + Math.sin(angle) * spiral;
    radii[i] = 2.2;
    const hue = (i / N) * 6;
    colors[i * 4] = 80 + 150 * Math.abs(Math.sin(hue));
    colors[i * 4 + 1] = 80 + 120 * Math.abs(Math.sin(hue + 2));
    colors[i * 4 + 2] = 150 + 100 * Math.abs(Math.sin(hue + 4));
    colors[i * 4 + 3] = 255;
  }
  return { start, target, colors, radii };
}

/**
 * Stock layers declare positions as `type: 'float64'` and split them into fp64
 * high/low parts, because `use64bitPositions()` is true for every coordinate
 * system except the offset ones. That is right for geographic data and wrong
 * for a GPU-computed float32 buffer — deck sizes the binding at 8 bytes per
 * component and the draw fails with "Vertex buffer is not big enough".
 *
 * Overriding one method opts out. This is the piece a real migration would
 * carry: GPU layout means a thin subclass per layer, not stock layers.
 */
class Fp32ScatterplotLayer extends ScatterplotLayer {
  static layerName = "Fp32ScatterplotLayer";
  use64bitPositions() {
    return false;
  }
}

const VIEW = new OrthographicView({ id: "gpu-layout", flipY: true });
const seed = seedArrays();

type GpuState = {
  transform: BufferTransform;
  buffers: [Buffer, Buffer];
  target: Buffer;
  current: 0 | 1;
  step: number;
};

function GpuLayout() {
  const [device, setDevice] = React.useState<Device | null>(null);
  // The buffer to render is held in state, not read from the ref during
  // render: the ping-pong swaps it outside React, so React has to be told.
  const [current, setCurrent] = React.useState<{
    buffer: Buffer;
    step: number;
  } | null>(null);
  const [status, setStatus] = React.useState("waiting for device");
  const [running, setRunning] = React.useState(true);
  // Control: bind the seed array directly instead of the GPU buffer, to tell a
  // broken buffer handoff apart from a broken layer/view setup.
  const [source, setSource] = React.useState<"buffer" | "array">("buffer");
  const gpu = React.useRef<GpuState | null>(null);

  // Built on deck.gl's own device — the same device the layers render with,
  // which is what makes the handoff zero-copy.
  React.useEffect(() => {
    if (!device) return;
    if (!BufferTransform.isSupported(device)) {
      // A terminal capability report, not a cascading update.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStatus(`BufferTransform unsupported on ${device.type}`);
      return;
    }
    /*
     * `usage` defaults to 0 — no flags at all. A buffer created without VERTEX
     * cannot be bound as a vertex buffer, so the layer renders nothing and
     * nothing is logged. Positions are both written by transform feedback and
     * read as vertex input, so they need both.
     */
    const usage = Buffer.VERTEX | Buffer.COPY_DST | Buffer.COPY_SRC;
    const buffers: [Buffer, Buffer] = [
      device.createBuffer({ data: seed.start, usage, id: "positions-a" }),
      device.createBuffer({
        data: seed.start.slice(),
        usage,
        id: "positions-b",
      }),
    ];
    const target = device.createBuffer({
      data: seed.target,
      usage: Buffer.VERTEX,
      id: "targets",
    });
    const transform = new BufferTransform(device, {
      vs: RELAX_VS,
      fs: RELAX_FS,
      vertexCount: N,
      outputs: ["positionOut"],
      bufferLayout: [
        { name: "positionIn", format: "float32x3" },
        { name: "target", format: "float32x3" },
      ],
    });
    gpu.current = { transform, buffers, target, current: 0, step: 0 };
    setStatus(`${device.type} · transform feedback ready`);
    setCurrent({ buffer: buffers[0], step: 0 });
    return () => {
      transform.destroy();
      buffers[0].destroy();
      buffers[1].destroy();
      target.destroy();
      gpu.current = null;
      setCurrent(null);
    };
  }, [device]);

  // One compute step per frame, then a redraw from the buffer just written.
  React.useEffect(() => {
    if (!current || !running) return;
    let raf = 0;
    const tick = () => {
      const state = gpu.current;
      if (state) {
        const read = state.buffers[state.current];
        const write = state.buffers[state.current === 0 ? 1 : 0];
        state.transform.run({
          // Without these the transform's own render pass clears deck.gl's
          // canvas to black every step. `discard` turns off the rasterizer
          // entirely, which is what a compute-only pass wants.
          discard: true,
          clearColor: false,
          clearDepth: false,
          clearStencil: false,
          inputBuffers: { positionIn: read, target: state.target },
          outputBuffers: { positionOut: write },
        });
        state.current = state.current === 0 ? 1 : 0;
        state.step += 1;
        setCurrent({ buffer: write, step: state.step });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // `current` is deliberately not a dependency: it changes every frame, and
    // re-running the effect per frame would tear the loop down and rebuild it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, current !== null]);

  const positionBuffer = current?.buffer ?? null;

  const layers = positionBuffer
    ? [
        new Fp32ScatterplotLayer({
          id: "gpu-nodes",
          /*
           * No readback: the layer reads the buffer the compute pass wrote.
           *
           * A raw GPU Buffer must be keyed by the layer's *internal* attribute
           * name (`instancePositions`), not the accessor name (`getPosition`).
           * AttributeManager tries `setExternalBuffer(buffers[attributeName])`
           * first and `setBinaryValue(buffers[accessorName])` second; a Buffer
           * under the accessor name takes the second path and is silently
           * ignored, rendering nothing. Typed arrays use the accessor name.
           */
          data: {
            length: N,
            attributes:
              source === "buffer"
                ? {
                    // `type: "float32"` is required. ScatterplotLayer declares
                    // instancePositions as `type: 'float64'` (it degrades to
                    // fp32 only when fp64 is off), so without the override deck
                    // sizes the binding at 8 bytes per component and the draw
                    // fails with "Vertex buffer is not big enough".
                    instancePositions: {
                      buffer: positionBuffer,
                      type: "float32" as const,
                      size: 3,
                    },
                    getFillColor: {
                      value: seed.colors,
                      size: 4,
                    },
                    getRadius: { value: seed.radii, size: 1 },
                  }
                : {
                    getPosition: { value: seed.start, size: 3 },
                    getFillColor: {
                      value: seed.colors,
                      size: 4,
                    },
                    getRadius: { value: seed.radii, size: 1 },
                  },
          },
          radiusUnits: "common" as const,
        }),
      ]
    : [];

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setRunning((r) => !r)}
          className="rounded-md border px-3 py-1 text-sm hover:bg-accent"
        >
          {running ? "Pause" : "Run"}
        </button>
        <button
          type="button"
          onClick={() =>
            setSource((v) => (v === "buffer" ? "array" : "buffer"))
          }
          className="rounded-md border px-3 py-1 text-sm hover:bg-accent"
        >
          source: {source}
        </button>
        <button
          type="button"
          onClick={async () => {
            const state = gpu.current;
            if (!state) return;
            // Readback is only for this probe — the render path never does it.
            const bytes = await state.buffers[state.current].readAsync(0, 24);
            const floats = new Float32Array(bytes.buffer, bytes.byteOffset, 6);
            setStatus(
              `buffer[0..1] = ${Array.from(floats)
                .map((v) => v.toFixed(1))
                .join(", ")}`
            );
          }}
          className="rounded-md border px-3 py-1 text-sm hover:bg-accent"
        >
          probe buffer
        </button>
        <p className="text-sm text-muted-foreground" data-testid="status">
          {status} · {N.toLocaleString()} nodes · step {current?.step ?? 0}
        </p>
      </div>
      <div className="relative h-[600px] w-full overflow-hidden rounded-lg border bg-background">
        <DeckGL
          views={VIEW}
          layers={layers}
          initialViewState={{ target: [450, 320, 0], zoom: 0 }}
          controller={{ doubleClickZoom: false }}
          deviceProps={{ debug: false, debugGPUTime: false }}
          onDeviceInitialized={(d: Device) => setDevice(d)}
          style={{
            position: "absolute",
            top: "0",
            left: "0",
            right: "0",
            bottom: "0",
          }}
        />
      </div>
    </div>
  );
}

const meta = {
  title: "Canvas/GPU layout",
  // These draw with WebGL, which crashes the headless test browser at random,
  // so they are left out of the test run. They still render in Storybook.
  tags: ["!test"],
  parameters: { layout: "padded" },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** Positions computed on the GPU, rendered without ever touching the CPU. */
export const ComputeToRender: Story = { render: () => <GpuLayout /> };
