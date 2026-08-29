/**
 * GLSL for the unit canvas.
 *
 * Shared conventions across all three programs:
 *
 * - Geometry is built in **CSS pixels**, not clip space, until the final
 *   conversion. `camera` is `[x, y, k]` and maps layout space to pixels as
 *   `pixel = point * k + camera.xy`, matching `d3-zoom`.
 * - `bucketDepth` carries the four paint-order depths for that kind (see
 *   `types.ts`). Layering is the depth test, not separate passes.
 * - `feather` is one device pixel expressed in CSS pixels, used as the
 *   antialiasing half-width.
 * - Fragments are **premultiplied**, to match the `one / one-minus-src-alpha`
 *   blend func and the canvas' own compositing.
 */

/**
 * Helpers shared by all three programs. `unpackState` exists because WebGL1
 * has no integer bitwise ops.
 */
const SHARED_GLSL = `
// Returns [selected, linked, focused] as 0/1 floats.
vec3 unpackState(float state) {
  return vec3(
    mod(state, 2.0),
    mod(floor(state / 2.0), 2.0),
    mod(floor(state / 4.0), 2.0)
  );
}

// Bucket precedence matches docplot's splitPoints (focused > selected > linked
// > plain). The bucket index doubles as paint order, which is the order docplot
// draws those buckets in (plain, selected, linked, focused).
float stateBucket(vec3 flags) {
  return flags.z > 0.5
    ? 3.0
    : (flags.x > 0.5 ? 1.0 : (flags.y > 0.5 ? 2.0 : 0.0));
}

float bucketDepthAt(vec4 depths, float bucket) {
  return bucket < 0.5
    ? depths.x
    : (bucket < 1.5 ? depths.y : (bucket < 2.5 ? depths.z : depths.w));
}

vec2 toClip(vec2 pixel, vec2 resolution) {
  return vec2(
    (pixel.x / resolution.x) * 2.0 - 1.0,
    1.0 - (pixel.y / resolution.y) * 2.0
  );
}
`;

/**
 * Node attributes arrive as from/to pairs mixed on the GPU, so a layout or
 * recolour transition costs one float uniform per frame instead of
 * re-uploading megabytes of buffer. Each channel has its own `t`, so a
 * recolour does not drag position along.
 *
 * This uses 8 vertex attributes, which is exactly the WebGL1 guaranteed
 * minimum. Real hardware provides 16, but anything added here should first
 * consider packing (position and radius into one vec3, say) rather than
 * claiming a ninth.
 */
const NODE_VERTEX_SHADER = `
precision highp float;

attribute vec2 corner;
attribute vec2 positionFrom;
attribute vec2 positionTo;
attribute float radiusFrom;
attribute float radiusTo;
attribute vec4 colorFrom;
attribute vec4 colorTo;
attribute float state;

uniform vec2 resolution;
uniform vec3 camera;
uniform vec4 selectedColor;
uniform vec4 bucketDepth;
uniform float plainAlpha;
uniform float focusMinRadius;
uniform float focusRingWidth;
uniform float positionT;
uniform float radiusT;
uniform float colorT;

varying vec4 vColor;
varying vec2 vOffset;
varying float vFillRadius;
varying float vRingOuter;

${SHARED_GLSL}

void main() {
  float k = camera.z;
  vec3 flags = unpackState(state);
  float bucket = stateBucket(flags);

  vec2 position = mix(positionFrom, positionTo, positionT);
  float radius = mix(radiusFrom, radiusTo, radiusT);
  vec4 color = mix(colorFrom, colorTo, colorT);

  float fillRadius = radius * k;
  float ringOuter = 0.0;
  if (flags.z > 0.5) {
    fillRadius = max(focusMinRadius, fillRadius);
    // docplot strokes focused points at lineWidth max(3 / k, 1) in layout
    // units, centered on the circle, so half the stroke shows outside the fill.
    ringOuter = max(focusRingWidth, k) * 0.5;
  }

  vec4 fill = flags.x > 0.5 ? selectedColor : color;
  vColor = vec4(fill.rgb, fill.a * (bucket > 0.5 ? 1.0 : plainAlpha));
  vFillRadius = fillRadius;
  vRingOuter = ringOuter;

  // 1.5px of slack keeps the antialiased edge inside the quad.
  vOffset = corner * (fillRadius + ringOuter + 1.5);

  vec2 pixel = position * k + camera.xy + vOffset;
  gl_Position = vec4(
    toClip(pixel, resolution),
    bucketDepthAt(bucketDepth, bucket),
    1.0
  );
}
`;

const NODE_FRAGMENT_SHADER = `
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

  gl_FragColor = vec4(base.rgb * alpha, alpha);
}
`;

const EDGE_VERTEX_SHADER = `
precision highp float;

// corner.x picks the end (0 = source, 1 = target); corner.y is the
// perpendicular offset (-1 / +1).
attribute vec2 corner;
attribute vec2 sourcePosition;
attribute vec2 targetPosition;
attribute vec4 sourceColor;
attribute vec4 targetColor;
attribute float weight;
attribute float state;

uniform vec2 resolution;
uniform vec3 camera;
uniform vec4 selectedColor;
uniform vec4 bucketDepth;
uniform float plainAlpha;
uniform float feather;

varying vec4 vColor;
varying float vEdgeOffset;
varying float vHalfWidth;

${SHARED_GLSL}

void main() {
  float k = camera.z;
  vec3 flags = unpackState(state);
  float bucket = stateBucket(flags);

  vec2 a = sourcePosition * k + camera.xy;
  vec2 b = targetPosition * k + camera.xy;
  vec2 delta = b - a;
  float len = length(delta);
  vec2 unit = len > 0.0001 ? delta / len : vec2(1.0, 0.0);
  vec2 normal = vec2(-unit.y, unit.x);

  // docplot's LINK_SCALE: weight 0..1 maps to 1..4 layout units, set as a
  // Canvas2D lineWidth inside the zoom transform, so it scales with k the same
  // way node radii do.
  float halfWidth = (1.0 + 3.0 * clamp(weight, 0.0, 1.0)) * k * 0.5;
  vHalfWidth = halfWidth;
  vEdgeOffset = corner.y * (halfWidth + feather);

  // Selected edges take the selection colour outright, matching the rule for
  // nodes. docplot only does this for focused-and-selected edges and leaves
  // plain-selected ones on the gradient; one rule is easier to read than two.
  vec4 gradient = mix(sourceColor, targetColor, corner.x);
  vec4 stroke = flags.x > 0.5 ? selectedColor : gradient;
  vColor = vec4(stroke.rgb, stroke.a * (bucket > 0.5 ? 1.0 : plainAlpha));

  vec2 pixel = mix(a, b, corner.x) + normal * vEdgeOffset;
  gl_Position = vec4(
    toClip(pixel, resolution),
    bucketDepthAt(bucketDepth, bucket),
    1.0
  );
}
`;

const EDGE_FRAGMENT_SHADER = `
precision highp float;

uniform float feather;

varying vec4 vColor;
varying float vEdgeOffset;
varying float vHalfWidth;

void main() {
  float d = abs(vEdgeOffset);
  float coverage = 1.0 - smoothstep(vHalfWidth - feather, vHalfWidth + feather, d);

  float alpha = vColor.a * coverage;
  if (alpha < 0.002) discard;

  gl_FragColor = vec4(vColor.rgb * alpha, alpha);
}
`;

const HULL_VERTEX_SHADER = `
precision highp float;

attribute vec2 corner;
attribute vec2 position;
// Full width and height in layout units. A circle sets both to its diameter.
attribute vec2 size;
attribute float shape;

uniform vec2 resolution;
uniform vec3 camera;
uniform float depth;

varying vec2 vOffset;
varying vec2 vExtent;
varying float vShape;

${SHARED_GLSL}

void main() {
  float k = camera.z;
  vExtent = size * 0.5 * k;
  vShape = shape;

  // 1.5px of slack keeps the antialiased edge inside the quad.
  vOffset = corner * (vExtent + 1.5);

  vec2 pixel = position * k + camera.xy + vOffset;
  gl_Position = vec4(toClip(pixel, resolution), depth, 1.0);
}
`;

const HULL_FRAGMENT_SHADER = `
precision highp float;

uniform vec4 hullColor;
uniform float feather;

varying vec2 vOffset;
varying vec2 vExtent;
varying float vShape;

void main() {
  float coverage;
  if (vShape < 0.5) {
    // Circle: the caller sets width and height to the diameter, so either
    // half-extent is the radius.
    coverage = 1.0 - smoothstep(
      vExtent.x - feather,
      vExtent.x + feather,
      length(vOffset)
    );
  } else {
    vec2 edge = vExtent - abs(vOffset);
    coverage =
      (1.0 - smoothstep(-feather, feather, -edge.x)) *
      (1.0 - smoothstep(-feather, feather, -edge.y));
  }

  float alpha = hullColor.a * coverage;
  if (alpha < 0.002) discard;

  gl_FragColor = vec4(hullColor.rgb * alpha, alpha);
}
`;

export {
  NODE_VERTEX_SHADER,
  NODE_FRAGMENT_SHADER,
  EDGE_VERTEX_SHADER,
  EDGE_FRAGMENT_SHADER,
  HULL_VERTEX_SHADER,
  HULL_FRAGMENT_SHADER,
};
