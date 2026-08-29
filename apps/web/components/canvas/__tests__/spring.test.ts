import { describe, expect, it } from "vitest";

import { createSpring, stepSpring } from "@/components/canvas/spring";

/** Runs at 60fps and returns the settling time in seconds. */
function settleSeconds(duration: number, bounce = 0): number {
  const spring = createSpring(duration, bounce);
  const dt = 1 / 60;
  for (let frame = 1; frame <= duration * 60 * 20; frame += 1) {
    if (stepSpring(spring, dt)) return frame * dt;
  }
  return Infinity;
}

function peakValue(duration: number, bounce: number): number {
  const spring = createSpring(duration, bounce);
  let peak = 0;
  for (let frame = 0; frame < duration * 60 * 20; frame += 1) {
    if (stepSpring(spring, 1 / 60)) break;
    peak = Math.max(peak, spring.value);
  }
  return peak;
}

describe("duration", () => {
  /**
   * The property the original constant got wrong. It used 2π, one period, and
   * a critically damped spring is still moving well after one period —
   * `duration: 1` settled in 1.83s. Behavioural assertions ("it settles",
   * "longer takes longer") passed against that happily, so this pins the
   * number.
   */
  it.each([0.1, 0.25, 0.5, 1, 2])("settles in about %ss", (duration) => {
    expect(settleSeconds(duration)).toBeCloseTo(duration, 1);
  });

  it("holds that ratio across the whole range, not just one value", () => {
    // A drifting ratio is the signature of an absolute settle threshold: a
    // shorter spring moves faster and takes proportionally longer to fall
    // under a fixed velocity cutoff.
    const ratios = [0.1, 0.5, 1, 2, 4].map((d) => settleSeconds(d) / d);
    const spread = Math.max(...ratios) - Math.min(...ratios);
    expect(spread).toBeLessThan(0.05);
  });
});

describe("bounce", () => {
  it("does not overshoot at 0", () => {
    expect(peakValue(1, 0)).toBeLessThanOrEqual(1.0001);
  });

  it("is critically damped at 0", () => {
    // Damping ratio one exactly: damping 2ω against 2*sqrt(stiffness) = 2ω.
    // Checked through behaviour — the fastest approach that never crosses.
    expect(peakValue(0.5, 0)).toBeLessThanOrEqual(1.0001);
    expect(peakValue(0.5, 0)).toBeGreaterThan(0.99);
  });

  it("overshoots more as it rises", () => {
    const peaks = [0.2, 0.5, 0.8].map((b) => peakValue(1, b));
    expect(peaks[0]).toBeGreaterThan(1);
    expect(peaks[1]).toBeGreaterThan(peaks[0]);
    expect(peaks[2]).toBeGreaterThan(peaks[1]);
  });

  it("takes longer to settle when negative, being overdamped", () => {
    expect(settleSeconds(1, -0.5)).toBeGreaterThan(settleSeconds(1, 0));
  });
});

describe("integration", () => {
  it("reaches the same place regardless of frame rate", () => {
    // Substepping is relative to the spring's own period, so a 15fps client
    // and a 120fps one must agree.
    const at = (fps: number) => {
      const spring = createSpring(1);
      const dt = 1 / fps;
      for (let t = 0; t < 0.5; t += dt) stepSpring(spring, dt);
      return spring.value;
    };
    expect(at(15)).toBeCloseTo(at(120), 2);
    expect(at(60)).toBeCloseTo(at(120), 2);
  });

  it("carries an initial velocity", () => {
    const resting = createSpring(1, 0, 0);
    const moving = createSpring(1, 0, 3);
    stepSpring(resting, 1 / 60);
    stepSpring(moving, 1 / 60);
    expect(moving.value).toBeGreaterThan(resting.value);
  });
});
