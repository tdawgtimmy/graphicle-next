# 2. Adopt deck.gl for the unit canvas, and compute layout on the GPU

## Status

Accepted — 2026-08-29

Supersedes the rendering-library decision in
[ADR 0001](0001-adopt-regl-for-webgl-rendering.md). The component boundary,
buffer contract, and phased approach that ADR established all stand.

## Context

ADR 0001 chose regl and deliberately scoped layout computation out, on the
grounds that rendering could be decided independently. **That scoping is what
has since broken.** Layout in graphicle runs in response to interaction — there
are several layout modes, and resizing or reordering nodes moves everything —
at up to 150k nodes. Layout is therefore not a separate concern downstream of
rendering; it wants to run on the GPU, and that makes it a constraint _on_ the
rendering library rather than a decision after it.

Two further things about ADR 0001 have not held up:

**Its rejection of luma.gl was inherited, not derived.** It reads: luma.gl
"would duplicate state already owned by Vuex + `bitVector`, adding an
abstraction layer the app doesn't need." graphicle has neither. The state model
is flat typed arrays passed as props
(`notes/decisions/unit-canvas.md`), which is precisely deck.gl's binary
attribute API. The objection was carried over from docplot's context during the
port, and in graphicle it inverts.

**regl cannot do GPU compute, at all.** Verified in source: regl requests only
`webgl`, never `webgl2` (`createContext` tries `webgl`,
`experimental-webgl`, `webgl-experimental`). Transform feedback is a WebGL2
feature, so GPU layout is not merely awkward on regl — it is impossible. A
canvas gets one context type, and buffers cannot cross contexts, so "regl for
rendering, something else for compute" means a CPU readback between them.

Its release history is also relevant but secondary: 2.1.0 in February 2021,
a single patch in November 2024. deck.gl 9.3.11 and luma.gl 9.3.6 both shipped
within the last week.

## Decision

Adopt **deck.gl** for the unit canvas, and compute layout on the GPU using the
same luma.gl device that renders.

### What stays

Gestures stay in `useCamera` over d3-zoom, and `<UnitCanvas />` keeps taking
`transform` as a prop. deck.gl's `OrthographicController` would pull the camera
inside the component and break the presentational boundary ADR 0001 set, for no
gain — d3-zoom already handles `deltaMode`, trackpad pinch, `translateExtent`,
and space-to-pan, and is tested. DeckGL runs with `controller={false}` and a
controlled `viewState`.

Camera _paths_ also stay ours. deck.gl interpolates orthographic view state
linearly; Van Wijk plus the calibrated spring (`camera-tween.ts`, `spring.ts`)
is better and already works, so it drives the controlled `viewState` rather
than being replaced.

`picking.ts` stays, for the reason in Consequences.

### `transition` becomes a duration

A single number in milliseconds, omitted for an instant cut. The previous
`{duration, bounce}` object is dropped: a duration is a simpler control, bounce
was never right for position or colour, and with the flight on a fixed duration
the calibrated spring is no longer needed — `spring.ts` is deleted and the
flight uses a cubic in-out over the Van Wijk path.

### Why deck.gl rather than luma.gl alone

deck.gl **is** luma.gl plus layers — `deck.device` is a luma.gl `Device`, so
transform feedback, WebGPU compute, and `texelFetch` are equally available
under it. Adopting luma.gl alone would swap regl's ~300 lines of plumbing for
luma's ~300 lines and save none of the code that motivated the question. If the
capability is the point, deck.gl is a superset.

### Evidence

A spike on `spike/deck-gl-unit-canvas` established, against the real data:

- Both renderers side by side from the same typed arrays.
- docplot's interleaved paint order reproduced exactly, using
  `DataFilterExtension` over nine layers sharing one set of buffers — GPU-side
  filtering, no CPU partitioning. The depth-ladder trick in the regl path is
  elegant but not load-bearing.
- deck.gl's own attribute transitions animating a layout change.
- **A transform-feedback compute pass writing a position buffer that a layer
  renders directly, with no readback** — the load-bearing assumption, and the
  reason to adopt at all.

## Consequences

**Positive**

- GPU layout becomes possible: compute and render share one device, and a
  layer binds the buffer the compute pass wrote.
- Deletes the shader set, draw-command plumbing, attribute-transition
  machinery, and camera hook.
- Attribute transitions gain `enter` callbacks and start/end/interrupt hooks,
  which handle entering and exiting nodes — docplot's `sparseJoin` problem,
  which the regl path does not solve (it requires equal lengths and cuts
  otherwise).
- WebGL2 lifts the vertex-attribute ceiling from 8 to 16. The regl node shader
  sits at exactly 8, the WebGL1 minimum, which was already constraining design.

**Negative / costs**

- **+132 KB gzipped.** Measured with esbuild, minified, React external:
  the regl stack (canvas + `useCamera` + picking) is 76.9 KB; the deck.gl stack
  is 208.8 KB.
- Migration of the rendering work from ADR 0001 phases 1–5.
- deck.gl's spring transitions are parameterised by stiffness and damping, not
  the calibrated duration/bounce in `spring.ts`
  (`notes/decisions/unit-canvas-camera-and-tweening.md`). Either wrap it or
  give up `duration` meaning settling time.
- **CPU edge endpoint resolution is not saved.** deck.gl cannot index one
  buffer from another either, so the pass building source/target positions and
  colours survives unchanged.
- Thin layer subclasses are required (see below), so "stock layers" overstates
  it.
- `picking.ts` stays. deck.gl's `pickObjects` is GPU readback bounded by
  `maxObjects` and can miss subpixel or occluded nodes; the quadtree range
  query is exact. deck.gl does not force its picking on us.

## Traps found in the spike

Recorded so they are not rediscovered. Every one of these fails **silently** —
wrong output or a blank canvas, with nothing logged.

1. **luma.gl enables `debug` outside production** (`nodeEnv !== 'production'`),
   which turns on GPU timestamp profiling, which opens a `TIME_ELAPSED` query
   per render pass. WebGL2 permits one at a time, so every layer draw fails
   with `INVALID_OPERATION` and nothing renders. Pass
   `deviceProps={{ debug: false }}`. Dev-only — production is unaffected.
2. **Binary attributes must match the layer's declared component size.**
   `getPosition` at `size: 2` renders correctly and then transitions to
   garbage, with deck reporting itself settled. Positions must be padded to
   `3N`.
3. **A GPU `Buffer` must be keyed by the internal attribute name**
   (`instancePositions`), not the accessor (`getPosition`). `AttributeManager`
   tries `setExternalBuffer(buffers[attributeName])` first and
   `setBinaryValue(buffers[accessorName])` second; a Buffer under the accessor
   name takes the second path and is ignored.
4. **`Buffer` usage defaults to `0`** — no flags. A buffer created with
   `device.createBuffer({data})` cannot bind as vertex input. Positions written
   by transform feedback and read as vertex input need
   `Buffer.VERTEX | Buffer.COPY_DST | Buffer.COPY_SRC`.
5. **View-state transitions need a controller.** `transitionDuration` and
   `transitionInterpolator` on a controlled `viewState` do nothing when
   `controller` is false, and `onViewStateChange` never fires. Nothing warns;
   the camera simply cuts.
6. **Stock layers declare positions as `float64`.** `use64bitPositions()`
   returns true for `default`, `lnglat`, _and_ `cartesian`, so deck sizes an
   external buffer at 8 bytes per component and the draw fails with "Vertex
   buffer is not big enough". Binding a float32 buffer needs a subclass
   overriding that method. GPU layout therefore implies a thin subclass per
   layer.

### Not a trap

Layer teardown errors (`finalization of ScatterplotLayer: Cannot read
properties of undefined`) were initially reported as a deck.gl defect. They are
not. An isolation harness mounting and unmounting under five configurations —
including the full nine-layer component — produces zero errors. They were
`model.destroy()` on layers whose model creation had already failed because of
trap 1, torn down by Vite HMR.

## Alternatives considered

| Option                                               | Rejected because                                                                                                                                                                                                     |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stay on regl                                         | Cannot do GPU compute at all — WebGL1 only, verified in source. Layout runs on interaction, so this forecloses the thing that matters.                                                                               |
| luma.gl alone                                        | deck.gl is luma.gl plus layers. Same compute primitives, and luma.gl alone saves none of the rendering code. A lateral move.                                                                                         |
| regl rendering + luma.gl compute on a second context | Buffers cannot cross contexts, so every layout iteration pays a CPU readback, and two GL stacks ship. Cheapest bundle delta (+37 KB) if the readback is acceptable.                                                  |
| Precompute layout server-side with igraph            | Already how `node_metrics` works, and dramatically simpler — but it only answers the layouts that are fixed per dataset, not the interactive ones. Worth doing _as well_ for any layout that turns out to be static. |

## Out of scope

- **The layout algorithm itself**, which is the larger piece of work. Naive
  O(n²) repulsion is fine to roughly 20k nodes; past that it needs spatial
  binning or Barnes-Hut on the GPU.
- **WebGL2 transform feedback vs WebGPU compute.** Transform feedback is
  vertex-shader-as-compute with no random access without packing data into
  textures, which is awkward for neighbour iteration. WebGPU compute is the
  right tool, but `@luma.gl/shadertools` ships no GLSL→WGSL transpiler and
  `Model` takes `source` (WGSL) or `vs`/`fs` (GLSL) as alternatives — so
  WebGPU means writing the shaders twice.
- Which layouts, if any, are better precomputed server-side.

## Migration plan

1. Port the node layer with the four state buckets and `DataFilterExtension`,
   validated against the same mock props and stories as ADR 0001 phase 1–2.
2. Port edges and hulls (phase 3), keeping the CPU endpoint resolution.
3. Keep `picking.ts` as-is; replace `useCamera` with `OrthographicController`,
   preserving space-to-pan via the controller's `dragPan` toggle.
4. Decide the transition parameterisation — wrap deck.gl's spring to preserve
   duration/bounce, or accept stiffness/damping.
5. Only then start on GPU layout, which is its own body of work.

If this is adopted, the vertex-attribute packing proposed for the regl node
shader is unnecessary — WebGL2 raises the ceiling and the constraint disappears.
