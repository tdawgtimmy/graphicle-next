import { TransitionInterpolator } from "@deck.gl/core";
import { interpolateZoom } from "d3-interpolate";

/**
 * A camera pose in the form `d3.interpolateZoom` works in: a centre in layout
 * coordinates, and the width of layout space visible across the viewport.
 */
type View = [number, number, number];

/**
 * Smooth zooming and panning along Van Wijk & Nuij's path.
 *
 * Linear interpolation of an orthographic view state — which is what deck.gl's
 * `LinearInterpolator` does — looks wrong whenever the start and end viewports
 * do not overlap: the content appears to accelerate as it zooms, and a long
 * move slews sideways at magnification instead of pulling back. Van Wijk solves
 * for a path of constant *perceived* velocity, which produces the "pull back,
 * travel, drop in" arc instead.
 *
 * `d3.interpolateZoom` interpolates views rather than view states, so the
 * conversion happens here. deck.gl's orthographic `zoom` is log2 of scale, and
 * `target` is the layout point at the viewport centre.
 */
class VanWijkInterpolator extends TransitionInterpolator {
  constructor() {
    super({
      compare: ["target", "zoom"],
      extract: ["target", "zoom", "width", "height"],
      required: ["target", "zoom", "width", "height"],
    });
  }

  interpolateProps(
    startProps: Record<string, unknown>,
    endProps: Record<string, unknown>,
    t: number
  ): Record<string, unknown> {
    const width = startProps.width as number;
    const start = toView(startProps, width);
    const end = toView(endProps, width);
    const view = interpolateZoom(start, end)(t);
    return {
      target: [view[0], view[1], 0],
      zoom: Math.log2(width / view[2]),
    };
  }

  /**
   * The path's own natural duration, so a longer flight takes proportionally
   * longer. deck.gl only consults this when `transitionDuration: 'auto'`.
   */
  getDuration(
    startProps: Record<string, unknown>,
    endProps: Record<string, unknown>
  ): number {
    const width = startProps.width as number;
    return interpolateZoom(toView(startProps, width), toView(endProps, width))
      .duration;
  }
}

function toView(props: Record<string, unknown>, width: number): View {
  const target = props.target as number[];
  const zoom = props.zoom as number;
  return [target[0], target[1], width / Math.pow(2, zoom)];
}

/** One instance is enough — the interpolator holds no per-transition state. */
const VAN_WIJK = new VanWijkInterpolator();

export { VanWijkInterpolator, VAN_WIJK };
export type { View };
