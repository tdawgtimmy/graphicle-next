import { interpolateZoom } from "d3-interpolate";

import type { UnitCanvasTransform } from "@/components/canvas/types";

/**
 * A camera pose in the form `d3.interpolateZoom` works in: a centre in layout
 * coordinates, and the width of layout space visible across the viewport.
 */
type View = [number, number, number];

function toView(
  transform: UnitCanvasTransform,
  width: number,
  height: number
): View {
  return [
    (width / 2 - transform.x) / transform.k,
    (height / 2 - transform.y) / transform.k,
    width / transform.k,
  ];
}

function fromView(
  view: View,
  width: number,
  height: number
): UnitCanvasTransform {
  const k = width / view[2];
  return { k, x: width / 2 - view[0] * k, y: height / 2 - view[1] * k };
}

/** Cubic in-out. */
function ease(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

type CameraFlight = {
  /** The camera at `elapsed` milliseconds in. */
  at: (elapsed: number) => UnitCanvasTransform;
  /** Milliseconds. */
  duration: number;
};

/**
 * A camera move along Van Wijk & Nuij's smooth zooming and panning path.
 *
 * Interpolating `{x, y, k}` linearly looks wrong whenever the start and end
 * viewports do not overlap: the content appears to accelerate as it zooms, and
 * a long move slews sideways at magnification instead of pulling back. Van Wijk
 * solves for a path of constant *perceived* velocity, producing the "pull back,
 * travel, drop in" arc instead. `d3.interpolateZoom` implements it.
 *
 * The canvas runs this itself rather than handing it to deck.gl. deck.gl's own
 * view-state transitions are implemented by its `Controller`, and this canvas
 * has none — the camera is a prop and gestures live in `useCamera`, so
 * `controller` is false and nothing would drive a transition.
 *
 * Retargeting mid-flight starts a fresh path from wherever the camera is, which
 * is position-continuous but not velocity-continuous. With a duration-based
 * ease that is the expected behaviour, and it keeps `transition` a single
 * number rather than a spring to tune.
 */
function createCameraFlight(
  from: UnitCanvasTransform,
  to: UnitCanvasTransform,
  width: number,
  height: number,
  duration: number
): CameraFlight {
  const path = interpolateZoom(
    toView(from, width, height),
    toView(to, width, height)
  );
  return {
    duration,
    at: (elapsed) => {
      const t = Math.min(1, Math.max(0, elapsed / duration));
      return fromView(path(ease(t)) as View, width, height);
    },
  };
}

export { createCameraFlight, toView, fromView, ease };
export type { View, CameraFlight };
