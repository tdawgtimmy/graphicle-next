/**
 * A scalar spring, parameterised by duration and bounce rather than by mass,
 * stiffness, and damping — following SwiftUI, because those are the terms
 * anyone tuning an animation actually thinks in.
 *
 * Springs rather than duration curves because a spring carries velocity as well
 * as position, so an interrupted animation continues from where it is at the
 * speed it is going. Inverting an easing curve recovers position continuity
 * only, and approximates the rest.
 */
type Spring = {
  /** Current value, animating toward 1. */
  value: number;
  /** Rate of change of `value`, per second. */
  velocity: number;
  /** Seconds. */
  duration: number;
  /** 0 is critically damped, positive overshoots, negative is overdamped. */
  bounce: number;
};

/** Longest step the integrator will take, for stability at low frame rates. */
const MAX_SUBSTEP = 1 / 120;
const SETTLE_VALUE = 1e-3;
const SETTLE_VELOCITY = 1e-3;

function createSpring(
  duration: number,
  bounce = 0,
  velocity = 0,
  value = 0
): Spring {
  return { value, velocity, duration: Math.max(duration, 1e-3), bounce };
}

/** Advances by `dt` seconds. Returns true once settled at 1. */
function stepSpring(spring: Spring, dt: number): boolean {
  const omega = (2 * Math.PI) / spring.duration;
  const stiffness = omega * omega;
  const damping =
    spring.bounce >= 0
      ? (4 * Math.PI * (1 - spring.bounce)) / spring.duration
      : (4 * Math.PI) / (spring.duration * (1 + spring.bounce));

  const steps = Math.max(1, Math.ceil(dt / MAX_SUBSTEP));
  const h = dt / steps;
  for (let i = 0; i < steps; i += 1) {
    const acceleration =
      -stiffness * (spring.value - 1) - damping * spring.velocity;
    spring.velocity += acceleration * h;
    spring.value += spring.velocity * h;
  }

  if (
    Math.abs(spring.value - 1) < SETTLE_VALUE &&
    Math.abs(spring.velocity) < SETTLE_VELOCITY
  ) {
    spring.value = 1;
    spring.velocity = 0;
    return true;
  }
  return false;
}

export { createSpring, stepSpring };
export type { Spring };
