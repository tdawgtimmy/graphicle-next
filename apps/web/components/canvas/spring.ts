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
  /** Seconds. See `ANGULAR_FREQUENCY` for exactly what this promises. */
  duration: number;
  /** 0 is critically damped, positive overshoots, negative is overdamped. */
  bounce: number;
};

/**
 * `duration` means **settling time**: at `bounce: 0` a spring reaches its
 * target in the time asked for, to within 0.2%.
 *
 * That is a calibration, not a derivation. The natural reading — angular
 * frequency `2π / duration`, one period — undershoots badly: a critically
 * damped spring is still moving long after one period, so `duration: 1`
 * actually settled in 1.83s. Solving numerically for the constant that puts
 * settling time at exactly `duration` gives 12.55, which is 4π to within a
 * tenth of a percent.
 *
 * With bounce the settling time drifts by design — overshoot means crossing the
 * target and coming back — so `duration` is a perceptual dial there, not a
 * promise. `bounce: 0.8` at `duration: 1` settles in about 2.8s.
 */
const ANGULAR_FREQUENCY = 4 * Math.PI;

/**
 * Both settle tests are dimensionless: the value spans 0 to 1 by construction,
 * and velocity is scaled by duration so a fast, short spring is not held to the
 * same absolute rate as a slow one. Without that scaling, settling time drifts
 * with duration — which is how the original miscalibration hid.
 */
const SETTLE_VALUE = 1e-3;
const SETTLE_VELOCITY = 1e-3;

/**
 * Longest integration step, as a fraction of the spring's own period rather
 * than an absolute number of seconds. Keeping it relative is what makes
 * settling time scale-invariant across durations.
 */
const MAX_SUBSTEP_RATIO = 0.05;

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
  const omega = ANGULAR_FREQUENCY / spring.duration;
  const stiffness = omega * omega;
  // Critical damping is 2ω. Bounce scales it down to overshoot, up to overdamp.
  const damping =
    spring.bounce >= 0
      ? 2 * omega * (1 - spring.bounce)
      : (2 * omega) / (1 + spring.bounce);

  const maxSubstep = MAX_SUBSTEP_RATIO / omega;
  const steps = Math.max(1, Math.ceil(dt / maxSubstep));
  const h = dt / steps;
  for (let i = 0; i < steps; i += 1) {
    const acceleration =
      -stiffness * (spring.value - 1) - damping * spring.velocity;
    spring.velocity += acceleration * h;
    spring.value += spring.velocity * h;
  }

  if (
    Math.abs(spring.value - 1) < SETTLE_VALUE &&
    Math.abs(spring.velocity) * spring.duration < SETTLE_VELOCITY
  ) {
    spring.value = 1;
    spring.velocity = 0;
    return true;
  }
  return false;
}

export { createSpring, stepSpring };
export type { Spring };
