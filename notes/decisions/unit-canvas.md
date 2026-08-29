# Unit canvas: design decisions

**Component:** `apps/web/components/canvas/unit-canvas.tsx`
**Related:** `notes/adr/0001-adopt-regl-for-webgl-rendering.md`

## Buffer shapes for position, size, color, and state

**Date:** 2026-08-29

The presentational component (per the ADR's Component boundaries) takes
already-computed per-node data as props and uploads it to regl buffers.
This fixes the concrete shape of that data — the component's actual data
contract — separately from the ADR, since it's an implementation detail
of the component rather than the regl-adoption decision itself.

All four are flat, node-indexed typed arrays, matching what docplot's
Vuex getters already produce for color and size (`nodeColors`,
`nodeSizes` in `store/modules/data.js`) rather than introducing a new
convention:

- **Position** — `Float32Array`, length `2N`, interleaved `[x0,y0,x1,y1,…]`.
- **Radius/size** — `Float32Array`, length `N`. This is the same array the
  picking quadtree indexes (see the ADR's Component boundaries and
  Consequences sections), so rendering and hit-testing can never disagree
  about a node's radius — there's one source of truth, not a copy kept in
  sync.
- **Color** — `Uint8ClampedArray`, length `4N` (RGBA), bound with
  `normalized: true` — identical shape to docplot's current `nodeColors`
  getter, so no conversion is needed between "value the store already
  computes" and "value the GPU attribute expects."
- **State** — `Uint8Array`, length `N`, a small integer code
  (plain/selected/linked/focused, or bit-flags within the byte if states
  can combine). This is the "collapsed attribute" from the ADR's
  migration plan step 2.

### Kept as separate buffers, not one interleaved vertex

Position, size, color, and state are four separate typed arrays/buffers,
not one interleaved struct-of-arrays vertex layout. They change on
different cadences — position on layout recompute, color on
data/selection-driven recoloring, state on interaction (hover/select/link/
focus), size rarely if ever after initial load — so keeping them separate
means each can be pushed to the GPU independently
(`regl.buffer().subdata()` on just the array that changed) instead of
re-uploading every attribute whenever any single one changes. Interleaving
would save one buffer bind per draw call, which isn't the bottleneck this
migration is solving (per-element Canvas2D draw calls are); keeping
update cost proportional to what actually changed is more valuable here
than shaving bind calls.

### Why not a bitvector, for either position/size or state

This isn't a style choice — it's a type and addressing mismatch, in two
separate ways:

- **Position and radius are continuous values.** `bitVector`
  (`utils/data/bitVector.js`) is a `Uint32Array`-backed bitset: one bit
  per node, 32 nodes packed per word. It can represent "is node _i_
  selected," not a floating-point coordinate. There was never a version
  of this where position/size could have been a bitvector; docplot itself
  never stored them that way.
- **State flags are boolean, but a bitvector still isn't usable as a GPU
  attribute directly.** A per-instance vertex attribute is fetched at
  `base + instanceID · stride` — one fixed-width scalar per instance. It
  can't address an individual bit inside a 32-bit word that's shared
  across 32 unrelated instances; there's no instance-aligned way to bind
  "bit 19 of word 4" as instance 147's attribute. The ADR's migration
  plan already accounts for this: step 2 collapses the separate
  selected/linked/focused bitvectors into one `Uint8` code per node. That
  collapse **is** the unpacking step, done once by whatever hook/module
  derives props (outside the component, per Component boundaries) — the
  component and regl never see a `bitVector` directly.

Bitvectors remain the right structure for what they're already used for:
fast CPU-side set operations (union, intersection, toggle) in the
business-logic layer that owns selection/link/focus state. They just
don't cross the props boundary into `unit-canvas.tsx` as-is — by the time
data reaches the component, it's already been flattened into the shapes
above.
