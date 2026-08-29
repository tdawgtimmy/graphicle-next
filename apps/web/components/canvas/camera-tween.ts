import { interpolateZoom } from "d3-interpolate";

import type { UnitCanvasTransform } from "@/components/canvas/types";

/**
 * A camera pose in the form `d3.interpolateZoom` works in: a center in layout
 * coordinates, and the width of layout space visible across the viewport.
 */
type View = [number, number, number];

/** How a camera move is animated. */
type CameraTransition = {
  /**
   * Seconds. Defaults to the duration `interpolateZoom` derives from the
   * path's own length, so a longer flight takes proportionally longer.
   */
  duration?: number;
  /**
   * 0 is critically damped — no overshoot. Positive bounces, negative is
   * overdamped. Defaults to 0.
   */
  bounce?: number;
};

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
  return {
    k,
    x: width / 2 - view[0] * k,
    y: height / 2 - view[1] * k,
  };
}

/**
 * Direction of travel through view space, in the metric Van Wijk's path is
 * built on: translation measured in screen-widths, zoom measured
 * logarithmically. Comparing raw `w` against `cx`/`cy` would be comparing
 * unlike units.
 */
function perceptualTangent(from: View, to: View): [number, number, number] {
  const w = from[2];
  const v: [number, number, number] = [
    (to[0] - from[0]) / w,
    (to[1] - from[1]) / w,
    Math.log(to[2] / from[2]),
  ];
  const length = Math.hypot(v[0], v[1], v[2]);
  if (length < 1e-9) return [0, 0, 0];
  return [v[0] / length, v[1] / length, v[2] / length];
}

function dot(a: [number, number, number], b: [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

type CameraTween = {
  /** Van Wijk path from where the camera was to where it is going. */
  path: (t: number) => View;
  /** The path's own natural duration, in seconds. */
  naturalDuration: number;
  /** Duration actually driving the spring, in seconds. */
  duration: number;
  bounce: number;
  /** Position along the path, 0 to 1. */
  progress: number;
  /** Rate of change of `progress`, per second. */
  velocity: number;
};

/** A small step either side of an endpoint, for sampling a tangent. */
const TANGENT_EPSILON = 1e-3;

function startCameraTween(
  from: View,
  to: View,
  transition: CameraTransition,
  previous: CameraTween | null
): CameraTween {
  const path = interpolateZoom(from, to);
  // d3 reports this in milliseconds.
  const naturalDuration = path.duration / 1000;
  const duration = Math.max(transition.duration ?? naturalDuration, 1e-3);

  let velocity = 0;
  if (previous) {
    // Retargeting. Carry the old velocity across rather than restarting from
    // rest, and rescale it: `progress` spans the whole path either way, so the
    // same perceptual speed is a different rate on a path of a different
    // length.
    const scaled =
      previous.velocity * (previous.duration / Math.max(duration, 1e-6));

    // Project onto the new path's initial tangent. A 1-D path parameter cannot
    // represent motion across the new path, so the off-tangent component is
    // dropped, and a reversal starts from rest instead of running backwards.
    const oldTangent = perceptualTangent(
      previous.path(Math.min(1, previous.progress)),
      previous.path(Math.min(1, previous.progress + TANGENT_EPSILON))
    );
    const newTangent = perceptualTangent(path(0), path(TANGENT_EPSILON));
    velocity = Math.max(0, scaled * dot(oldTangent, newTangent));
  }

  return {
    path,
    naturalDuration,
    duration,
    bounce: transition.bounce ?? 0,
    progress: 0,
    velocity,
  };
}

/** Longest step the integrator will take, for stability at low frame rates. */
const MAX_SUBSTEP = 1 / 120;
const SETTLE_POSITION = 1e-3;
const SETTLE_VELOCITY = 1e-3;

/**
 * Advances the spring driving the path parameter by `dt` seconds. Returns true
 * once it has settled.
 *
 * Springs rather than a duration curve because a spring carries velocity as
 * well as position, so an interrupted move continues from where it is at the
 * speed it is going. Parameterised by duration and bounce following SwiftUI,
 * rather than by mass, stiffness, and damping.
 */
function stepCameraTween(tween: CameraTween, dt: number): boolean {
  const omega = (2 * Math.PI) / tween.duration;
  const stiffness = omega * omega;
  const damping =
    tween.bounce >= 0
      ? (4 * Math.PI * (1 - tween.bounce)) / tween.duration
      : (4 * Math.PI) / (tween.duration * (1 + tween.bounce));

  const steps = Math.max(1, Math.ceil(dt / MAX_SUBSTEP));
  const h = dt / steps;
  for (let i = 0; i < steps; i += 1) {
    const acceleration =
      -stiffness * (tween.progress - 1) - damping * tween.velocity;
    tween.velocity += acceleration * h;
    tween.progress += tween.velocity * h;
  }

  if (
    Math.abs(tween.progress - 1) < SETTLE_POSITION &&
    Math.abs(tween.velocity) < SETTLE_VELOCITY
  ) {
    tween.progress = 1;
    tween.velocity = 0;
    return true;
  }
  return false;
}

/** The view at the tween's current progress. */
function currentView(tween: CameraTween): View {
  return tween.path(Math.max(0, Math.min(1, tween.progress)));
}

export {
  toView,
  fromView,
  startCameraTween,
  stepCameraTween,
  currentView,
  perceptualTangent,
};
export type { View, CameraTransition, CameraTween };
