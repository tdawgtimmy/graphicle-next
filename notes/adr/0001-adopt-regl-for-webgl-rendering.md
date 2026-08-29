# 1. Adopt regl for WebGL-based canvas rendering

## Status

Proposed — 2026-08-29

## Target

This ADR guides the migration of the unit visualization canvas into
**graphicle**. The Context below describes docplot's current implementation as
the design being ported _from_ — read every reference to `UcbCanvas.vue`,
`canvasMixin.js`, Vuex, and the worker files below as the source material and
prior art, not code this ADR expects to be edited in place. Where the Decision
and Migration plan sections say "finish" or "fix," read that as "port and
rebuild fresh in graphicle, using docplot's sketch as the design reference".

## Component boundaries

`unit-canvas.tsx` is a **presentational rendering component**: given
already-computed props (position/color/size typed arrays, a per-node state
attribute, camera/viewport transform), it sets up the regl context and
issues draw calls. It does not fetch data, run layout algorithms,
orchestrate the layout worker, or derive selection/interaction state.
(Concrete buffer shapes: `notes/decisions/unit-canvas.md`.)

Everything docplot currently does in Vuex getters and the `UnitLayout.vue`
worker-pipe (layout computation, `bitVector` derivation, cross-filtering)
belongs in separate hooks/modules in graphicle — e.g. a `useUnitLayout`
hook and a worker-client module — that a parent/feature component composes
together with `<UnitCanvas />`, passing the results down as props. Picking
is the one blurry case: the component maintains a CPU-side quadtree over
the same position/radius data it renders from, used for both single-point
hit-testing (hover/click) and rectangular range queries (lasso/brush
selection). Building and querying that index are rendering-adjacent
concerns and live inside the component, surfaced as `onPick(nodeIndex)`
and `onPickRange(nodeIndices)` callback props; deciding what a pick
_means_ (updating selection state) is business logic and stays outside
it.

This reorders the migration plan below: the component is built and
validated first, against static/mock props, before whatever layout/worker
logic ends up feeding it — which is a separate decision (see
[Out of scope](#out-of-scope)).

## Context

The unit visualization (`UcbCanvas.vue` + `canvasMixin.js`) currently renders
with immediate-mode Canvas2D:

- Layout (cluster nesting, circle/grid packing, force-fill, point placement)
  runs synchronously on the main thread in `canvasMixin.js` and
  `UcbCanvas.vue`, triggered by Vuex watchers (`nodeWatcher` →
  `clusterWatcher` → `setLayout`).
- Node color and size are recomputed as flat typed arrays
  (`Uint8ClampedArray`, `Float32Array`) by Vuex getters in
  `store/modules/data.js` (`nodeColors`, `nodeSizes`), indexed by node index.
- Selection/interaction state (brushed, linked, selected, colored, sized,
  excluded, expanded) is stored as `bitVector` instances
  (`utils/data/bitVector.js`), a `Uint32Array`-backed bitset.
- `renderGraph()` in `canvasMixin.js` draws every frame by splitting points
  and links into four CPU-side layers (plain / selected / linked / focused)
  via `bitVector.getBit()`, then issuing a separate Canvas2D draw pass per
  layer, per element (`ctx.arc`, `ctx.stroke`, `ctx.fillRect`, one call per
  node/edge/label).
- A worker-based layout pipeline was started but never finished or wired in:
  `components/UnitLayout.vue`, `workers/LayoutWorker.worker.js`,
  `utils/workers/workerPipe.js`, `encodeMsg.js`/`decodeMsg.js`. The worker
  handler (`layoutGrid`) is an empty stub that never replies,
  `UnitLayout.vue` references worker message types
  (`LAYOUT_GRID_REQUEST`/`LAYOUT_CIRCLE_REQUEST`/`LAYOUT_PHYLLO_REQUEST`)
  that don't exist in `workers/types.js`, its `created()` hook ends on an
  incomplete assignment (`this.queue = `), and it is not imported anywhere
  in the app.

This works but does not scale: per-element Canvas2D calls degrade linearly
with node/edge count, and the four-pass layer split repeats point iteration
on every render. The existing plan (before this ADR) was to finish the
worker pipeline and render through it via WebGL, using `regl`. `TWGL` and
`luma.gl` have since emerged as alternatives worth weighing before
committing engineering time.

## Decision

Adopt **regl** as the WebGL rendering library for the canvas visualization.

This decision is standalone: it covers rendering only, not how layout is
computed or where. See [Out of scope](#out-of-scope).

Reasoning:

- regl's command model (`regl({ attributes, uniforms, primitive, count })`)
  maps directly onto data this codebase already produces: flat typed arrays
  keyed by node index (`nodeColors`, `nodeSizes`) and `ArrayBuffer` payloads
  designed for structured-clone-free transfer (`layoutBuffer()` in
  `UnitLayout.vue`). No intermediate object model is needed between "typed
  array from the store" and "GPU buffer."
- regl manages GL state diffing and caching, which `TWGL` does not — `TWGL`
  is a thinner set of buffer/program helpers and would require hand-rolling
  the state management regl gives for free, for no benefit specific to this
  app's needs.
- `luma.gl` is a heavier, class-based engine (the foundation of `deck.gl`)
  with its own `Model`/`Transform`/`Framebuffer` abstractions and a scene
  model. This project already owns its scene state via Vuex + `bitVector`s;
  adopting `luma.gl` would mean maintaining two competing state models
  side by side. It's the right tool if this were being rebuilt on top of
  `deck.gl` layers — it is not, here.
- The existing codebase leans on d3's functional, data-driven style
  (`d3-scale`, `d3-collection`, `d3-zoom`, `d3-timer`). regl's programming
  model is a closer match to that style than either alternative.

## Out of scope

This ADR decides the rendering library only. It does **not** decide:

- Whether or how layout computation moves off the main thread — a worker
  pipeline, following or replacing docplot's abandoned `UnitLayout.vue` /
  `LayoutWorker.worker.js` sketch, its message-type contract, the
  `ArrayBuffer` transfer scheme, or worker pool sizing.
- How layout state, selection state, or cross-filtering are computed or
  owned in graphicle. The `useUnitLayout`-shaped hook mentioned in
  [Component boundaries](#component-boundaries) is illustrative of the
  boundary, not a prescription for its internals.

Those are real architectural decisions with their own alternatives worth
weighing (main-thread vs. worker, message shape, pool size, how much of
docplot's layout algorithms to reuse vs. rewrite) and deserve their own
discussion and ADR, not a byproduct of the rendering-library choice made
here.

## Consequences

**Positive**

- Node/edge counts that currently degrade Canvas2D frame time become
  cheap: one instanced draw call per primitive type (points, lines)
  instead of one Canvas2D call per element.
- The four-pass `splitPoints`/`splitLinks` CPU split
  (`canvasMixin.js:549`) can collapse into a single per-node `Uint8`
  state attribute (plain/selected/linked/focused) uploaded once and
  branched on on the GPU, removing repeated array partitioning on every
  render.
- regl buffers can be fed directly from flat typed arrays regardless of
  where they're computed — main thread or a future worker — so this
  decision imposes no rework if/when the (separate) layout/worker ADR
  lands.

**Negative / risks**

- Text labels (`layoutLabels()`, cluster count labels) and the SVG brush
  overlay (`<svg>` + `d3-brush` in `UcbCanvas.vue`) have no
  straightforward regl equivalent. Plan is a hybrid render stack: regl
  `<canvas>` for nodes/edges/hulls, existing SVG layer kept for brush and
  labels, composited via CSS (the app already layers `<canvas>` and
  `<svg>` this way).
- Hit-testing is a CPU-side quadtree, built from the same position/radius
  data feeding the render buffers, replacing docplot's `findPoint`/
  `findPoints` (an O(n) linear scan with no spatial index at all today).
  A quadtree is required regardless of rendering approach — `findPoints`
  backs the rectangular `d3-brush` selection, a range query GPU picking
  (rendering node index as color to an offscreen framebuffer, reading
  back the pixel under the cursor) only answers cheaply for a single
  point, not a region — so one CPU-side index serves both hover/click and
  brush selection, and both queries agree by construction. The index is
  rebuilt only when position/radius change (i.e., on layout updates), not
  per frame or per pointer event, so its cost is amortized against the
  same cadence as the (separate) layout recomputation, not the render
  loop. This is new work, not a port — docplot never had a spatial index
  either.
- `gl_PointSize`-based circles (the simplest approach) have inconsistent
  max-size and antialiasing behavior across GPUs/browsers; instanced
  quads with a fragment-shader circle (signed-distance discard) are more
  portable but require an extra attribute (per-instance quad offset) and
  more shader code than a first pass might assume.
- Two rendering code paths (Canvas2D, WebGL) will coexist during
  migration, doubling the surface area to keep correct until the old
  path is deleted.

## Alternatives considered

| Option                                                               | Rejected because                                                                                                                                                                                         |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TWGL                                                                 | Lower-level than needed; would require reimplementing regl's state-diffing/caching by hand with no offsetting benefit for this app's scale.                                                              |
| luma.gl                                                              | Heavier, TypeScript-first engine with its own scene/model abstractions (built for deck.gl); would duplicate state already owned by Vuex + `bitVector`, adding an abstraction layer the app doesn't need. |
| Stay on Canvas2D, optimize in place (dirty rects, offscreen caching) | Buys some headroom but doesn't fix the fundamental per-element draw-call scaling; also doesn't address the abandoned worker/layout-offload goal that motivated this migration in the first place.        |

## Migration plan

Rendering only. Every phase here builds and validates `unit-canvas.tsx` against
static/mock props, so none of it depends on how or where layout ends up being
computed.

1. **Build `unit-canvas.tsx` as a presentational component**, rendering
   nodes only, from static/mock typed-array props. This validates the regl
   draw pipeline (context setup, buffer upload, instanced draw call,
   resize handling) and the component's prop contract in isolation, per
   [Component boundaries](#component-boundaries) above. Visual reference:
   docplot's plain-point Canvas2D output.
2. **Add selected/linked/focused rendering** to the component, driven by a
   `state` prop (per-node `Uint8`, passed in — not derived by the
   component). This replaces docplot's `bitVector`-driven four-pass split
   with one collapsed attribute, but deriving that attribute from
   selection/link/focus state is the caller's job, not the component's.
3. **Port edges** (instanced line quads with gradient-equivalent
   per-vertex color) and **cluster hulls** (circles via the same point
   shader, grid rects via instanced quads) — still presentational,
   extending the component's props.
4. **Build picking**: a CPU-side quadtree inside the component, indexing
   the same position/radius props it renders from directly (no
   intermediate per-node objects — an accessor-based index over the
   typed arrays, e.g. `d3-quadtree` fed integer node indices with x/y
   accessors into the arrays, or a flat/typed-array-native index such as
   `flatbush`/`kdbush`). Rebuilt only when position/radius props change.
   Supports point queries (`onPick(nodeIndex)`, hover/click) and
   rectangular range queries (`onPickRange(nodeIndices)`, lasso/brush),
   replacing docplot's O(n) `findPoint`/`findPoints`.
5. **Build the label/brush layer**: SVG + `d3-brush`, matching docplot's
   approach, composited over the regl `<canvas>` — labels stay SVG/DOM
   permanently (individual nodes are never labeled, only clusters; the
   brush selection overlay is likewise singular), not a future regl/SDF
   pass. There is no existing Canvas2D path in graphicle to delete, so
   this phase is new work rather than a removal step.

Wiring the finished component up to real, computed layout data is a follow-on
step that depends on the layout/worker migration, not anything above.
