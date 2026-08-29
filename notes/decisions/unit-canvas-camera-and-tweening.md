# Unit canvas: camera and tweening

**Component:** `apps/web/components/canvas/unit-canvas.tsx`
**Hook:** `apps/web/components/canvas/use-camera.ts`
**Related:** `notes/adr/0001-adopt-regl-for-webgl-rendering.md`,
`notes/decisions/unit-canvas.md`

## Date

2026-08-29

## Why this is a decision doc and not an ADR

The rendering-library ADR deliberately left interaction and animation out of
scope. Nothing here reverses it: the camera stays a prop, the component stays
presentational. These are the implementation decisions that fall out of that
boundary once you actually try to move the camera and the nodes.

## The camera is a prop, not component state

`<UnitCanvas transform={…} />` takes the camera as a value. It does not own
pan/zoom, and there is no `defaultTransform` / uncontrolled mode.

The deciding reason is that the camera has more than one author. A pointer
gesture, a zoom control, a "reset view" button, and an AI-issued "focus node
4213" all need to move it. A prop makes every one of those the same operation.
An internally-owned camera would make the AI path reach through an imperative
handle for something the gesture path gets for free.

Second reason: the moment selection gestures land (ADR phase 4/5), a component
that owned the pointer stream for panning would also have to arbitrate between
panning and selecting — docplot's `mode: 'zoom' | 'selection'` switch. That is
interaction policy, and it belongs with the code that knows what a selection
means.

Gesture logic lives in `useCamera`, which any wrapper composes. It is a thin
wrapper over **d3-zoom** rather than hand-rolled input handling. The first
version was hand-rolled and worked, but only for the case it was tested on:

- Wheel deltas were treated as pixels. Firefox reports `deltaMode 1` (lines,
  roughly 3 per notch rather than 100), which made zooming there about thirty
  times too slow.
- A macOS trackpad pinch arrives as ctrl+wheel with much smaller deltas;
  d3 scales those by 10, and we did not.
- There was no touch pinch and no `translateExtent`, so the content could be
  panned off screen with no way back.

d3-zoom also binds `wheel` non-passively, which matters because React registers
`wheel`, `touchstart`, and `touchmove` as **passive** at the root container:
`preventDefault()` inside a React `onWheel` is silently a no-op and the page
scrolls while the canvas zooms.

d3-zoom keeps its own transform on the DOM node (`__zoom`), which is a second
writer of the kind rejected below. The hook owns reconciling the two in one
place — gestures flow out through `setTransform`, and anything set from outside
is pushed back into d3 — so callers still see a single source of truth. Two
behaviours are configured away from d3's defaults: double-click-to-zoom is
disabled (double-click belongs to the canvas), and one-finger touch is left to
selection so that only a two-finger pinch reaches the camera.

One behaviour deliberately changed in the swap: releasing space mid-drag now
finishes the pan instead of cancelling it. d3 consults the modifier only when a
gesture starts, which matches Figma — once you are panning, letting go does not
drop you.

### Rejected: an imperative escape hatch for per-frame writes

An earlier sketch kept `transform` as the prop but added a ref handle whose
`setCamera()` wrote straight to the draw state, bypassing React for gesture and
tween frames. It is rejected because it creates two writers to one piece of
state with no defined precedence:

- Mid-gesture, the prop is stale. Any unrelated re-render — a sibling, a hover,
  a Storybook control — fires the uniform effect with the stale value and snaps
  the camera backwards for a frame. A caller cannot prevent this, because a
  caller does not control what else re-renders.
- Every exit path (pointerup, pointercancel, blur, unmount mid-tween) has to
  remember to commit, or the prop is permanently wrong.
- Every other reader — a zoom readout, a minimap, the AI asking where the
  camera is — sees the pre-gesture value for the whole gesture.

The render cost it was avoiding is not real at this scale: the wrapper re-render
is a div and a canvas, and the nodes are typed arrays, not elements. If the
surrounding tree ever makes it expensive, the fix is a memo boundary, not a
second write path.

## Tweening is a prop on the component

`<UnitCanvas transition={…} />`. When `transform` changes and a transition is
configured, the component animates from where it currently is to the new prop
value.

This keeps one writer. The component's intermediate frames are never
authoritative — the destination is always the prop — so a re-render mid-tween
with the same prop value is a no-op instead of a race. It is also zero React
renders per frame, which is what the rejected escape hatch was reaching for,
obtained honestly.

The API stays small on purpose: one `transition` prop. `onTransitionEnd` is
worth adding when something needs to sequence moves. `onTransitionStart` is
not — the caller initiated the change. **`onTransitionFrame` is never worth
adding**: a callback firing 120×/sec into React is the stale-prop problem
climbing back in through the window. A live readout wants an external store.

This does not violate the presentational boundary. Interpolating between two
given camera values is rendering policy — _how_ to get from A to B visually —
not deciding where to go. CSS transitions live on the element, not in the state
manager. Two things fall out in favour of it: Van Wijk needs the viewport size
to convert transform↔view and the component is the only thing that has it
without re-deriving, and `prefers-reduced-motion` gets honoured once instead of
in every caller.

### The split

- **Gestures** set `transform` per frame with no transition. Cheap, and the
  case where per-frame React is easiest to reason about.
- **UI and AI moves** set `transform` once with a transition. The long,
  frequent case, at zero render cost.

## Camera paths: Van Wijk, sprung on the path parameter

Linear interpolation of `{x, y, k}` looks wrong whenever the start and end
viewports do not overlap: the content appears to accelerate as it zooms, and a
long move slews sideways at high magnification instead of pulling back.

Use **Van Wijk & Nuij's smooth zooming and panning**, already implemented as
`d3.interpolateZoom` in `d3-interpolate`. It solves for a path of constant
_perceived_ velocity, produces the "pull back, travel, drop in" arc for free,
and exposes a recommended duration derived from the path length.

It interpolates _views_ — `[centerX, centerY, worldWidth]` — not transforms, so
convert at the edges. With a viewport `W × H` in CSS pixels:

```
view      = [(W / 2 - x) / k, (H / 2 - y) / k, W / k]
transform = { k: W / w, x: W / 2 - cx * k, y: H / 2 - cy * k }
```

### Zoom and pan are not separately tweenable

Screen-space velocity is world velocity × `k`, so the perceptually correct path
couples pan and zoom — that coupling _is_ the algorithm. Springing `x`, `y`, and
`k` independently throws it away: the three face wildly different displacements
(thousands of world units against a 0.5 zoom delta), settle at different times,
and the content swims rather than the camera moving. At high zoom a long pan
streaks across the screen at exactly the velocity Van Wijk exists to prevent.

So: **one spring, driving the path parameter `s`**. One settle time, one
velocity, one retarget point. Pure pan and pure zoom are degenerate Van Wijk
paths and need no special case, so there is no API to expose here — separating
them adds an axis whose only outcomes are wrong.

### `duration` means settling time

The spring's angular frequency is `4π / duration`, which is a calibration
rather than a derivation. The natural reading — `2π / duration`, one period —
undershoots badly, because a critically damped spring is still moving long
after one period: `duration: 1` settled in 1.83s, and the ratio drifted with
duration (2.23x at 0.25s, 1.68x at 2s) because the settle threshold was an
absolute velocity cutoff rather than a dimensionless one.

Both are fixed: velocity is compared scaled by duration, the integration
substep is a fraction of the spring's own period rather than a fixed number of
seconds, and the frequency constant was solved numerically for "settles in
exactly `duration`" — giving 12.55, which is 4π to within a tenth of a percent.

Worth recording _how_ that hid: the original tests asserted that the spring
settles, that bounce overshoots, and that a longer duration takes longer. All
three pass against a wide range of wrong constants. Behavioural assertions were
not enough; the number needed pinning directly.

### Retargeting

Springs rather than duration curves, because a spring is stateful: it carries
position _and_ velocity, so retargeting means continuing from the current
position at the current velocity rather than restarting. Inverting the easing
function is the duration-curve workaround for the same problem and is strictly
weaker — it recovers position continuity and only approximates velocity.

Retargeting is 1-D: take the current `s` and `ds/dt`, build the new Van Wijk
path from the current view, and seed the new spring by projecting the old
velocity onto the new path's initial tangent. Projection discards the
off-tangent component; that is imperceptible at small retarget angles, and
Apple's additive model is the faithful alternative if it ever is not.

This is the bug docplot has. `canvasMixin.js` stops the timer and restarts from
`prevPoints` — the last _committed_ layout, not the current interpolated
position — so a fast re-cluster visibly snaps.

**Gestures cancel an in-flight tween rather than composing with it.** Blending a
live pan into a running zoom means defining what happens when they disagree, and
there is no good answer. Figma cancels.

## Node attributes tween on the GPU

The camera is three floats, so CPU tweening is free. Node attributes are not:
interpolating 150k positions on the CPU means writing 300k floats and
re-uploading 1.2MB **every frame**, which is the cost the regl migration exists
to eliminate. docplot does exactly this because Canvas2D gave it no choice.

Upload `from` and `to` buffers, send one `t` uniform per frame, `mix()` in the
vertex shader. Zero re-uploads, one float per frame. This is the strongest
single argument for the ADR's rendering choice.

No new props: when `positions` changes and a transition is configured, the
component keeps the outgoing buffer as `from` and animates. Same structure as
the camera — one writer, component owns only intermediate frames.

### The caller owns node identity

Mixing index _i_ only means something if _i_ is the same entity in both arrays.
If nodes enter, exit, or get re-sorted, index _i_ interpolates node 5 toward
where node 900 used to be. The component cannot fix this; it has no idea what a
node is.

docplot draws this boundary in the right place: `sparseJoin(prevPoints,
nextPoints)` produces `{enter, update, exit}` in the store layer, and enter/exit
are expressed _as coordinates_ — entering nodes start at the bottom-right corner
with radius 0, exiting nodes shrink to 0 and fly back to it. Keep that: the
caller owns the join and encodes enter/exit into the `from` arrays. Radius 0 and
alpha 0 are already expressible in the existing buffers, so the component stays
ignorant.

### Consequences

- **Per-channel clocks, automatically coordinated.** Start a transition per
  channel whose array reference changed. Channels changing in one commit share a
  start time and identical curves, so they synchronise for free — and a recolour
  does not drag position along, which is the whole reason these are separate
  buffers (`notes/decisions/unit-canvas.md`).
- **`state` never tweens.** It is a discrete bit field; interpolating it is
  meaningless. Instant switch.
- **Retargeting needs a CPU bake.** Mid-transition, the current interpolated
  values live on the GPU. One O(N) CPU pass bakes them into a new `from` buffer,
  then restart — once per retarget, not per frame.
- **Bounce per channel.** Critically damped for position: overshoot means nodes
  escaping their cluster and colliding. Bounce is fine on size, and harmful on
  colour, where channels clamp.
- **Stagger is a per-node attribute.** docplot offsets each point by
  `delay * i` for a cascade. On the GPU that is a per-node delay, which is
  strictly better — cascade by cluster, by value, or by distance from the focal
  point, not just by array index.
- **Edges are suppressed during a position tween**, as docplot does via its
  `tweening` flag. Edge endpoints are CPU-derived from node positions, so
  drawing them mid-tween would mean rebuilding endpoint buffers every frame;
  they are also visual noise during a layout change. Rebuild once on settle.
- **The picking quadtree rebuilds on settle, not per frame**, and picking is
  disabled during a position tween rather than hit-testing against positions
  that are visibly lying.
- **`prefers-reduced-motion` skips to the target.** Honoured in the component,
  so no caller has to remember.
