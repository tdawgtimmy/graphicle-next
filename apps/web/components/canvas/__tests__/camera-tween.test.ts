import { describe, expect, it } from "vitest";

import {
  currentView,
  fromView,
  perceptualTangent,
  startCameraTween,
  stepCameraTween,
  toView,
  type View,
} from "@/components/canvas/camera-tween";

const WIDTH = 800;
const HEIGHT = 600;

/** Runs the spring at 60fps for at most `seconds`, returning frames elapsed. */
function settle(
  tween: ReturnType<typeof startCameraTween>,
  seconds = 10
): number {
  const dt = 1 / 60;
  let frames = 0;
  while (frames < seconds * 60) {
    frames += 1;
    if (stepCameraTween(tween, dt)) return frames;
  }
  return frames;
}

describe("toView / fromView", () => {
  it("round-trips a transform", () => {
    const transform = { x: -120, y: 45, k: 2.5 };
    const view = toView(transform, WIDTH, HEIGHT);
    const back = fromView(view, WIDTH, HEIGHT);
    expect(back.x).toBeCloseTo(transform.x, 6);
    expect(back.y).toBeCloseTo(transform.y, 6);
    expect(back.k).toBeCloseTo(transform.k, 6);
  });

  it("puts the view center at the middle of the viewport", () => {
    // A layout point at the view's center should land on the screen's center.
    const view: View = [100, 50, 400];
    const transform = fromView(view, WIDTH, HEIGHT);
    expect(100 * transform.k + transform.x).toBeCloseTo(WIDTH / 2, 6);
    expect(50 * transform.k + transform.y).toBeCloseTo(HEIGHT / 2, 6);
  });
});

describe("stepCameraTween", () => {
  it("settles at the target", () => {
    const tween = startCameraTween([0, 0, 800], [500, 500, 200], {}, null);
    const frames = settle(tween);
    expect(frames).toBeLessThan(600);
    expect(tween.spring.value).toBe(1);
    expect(currentView(tween)[0]).toBeCloseTo(500, 3);
    expect(currentView(tween)[2]).toBeCloseTo(200, 3);
  });

  it("does not overshoot when critically damped", () => {
    const tween = startCameraTween(
      [0, 0, 800],
      [500, 0, 800],
      { duration: 0.5, bounce: 0 },
      null
    );
    let peak = 0;
    for (let i = 0; i < 300; i += 1) {
      if (stepCameraTween(tween, 1 / 60)) break;
      peak = Math.max(peak, tween.spring.value);
    }
    expect(peak).toBeLessThanOrEqual(1.0001);
  });

  it("overshoots when given bounce", () => {
    const tween = startCameraTween(
      [0, 0, 800],
      [500, 0, 800],
      { duration: 0.5, bounce: 0.6 },
      null
    );
    let peak = 0;
    for (let i = 0; i < 300; i += 1) {
      if (stepCameraTween(tween, 1 / 60)) break;
      peak = Math.max(peak, tween.spring.value);
    }
    expect(peak).toBeGreaterThan(1);
  });

  it("takes longer with a longer duration", () => {
    const quick = startCameraTween(
      [0, 0, 800],
      [500, 500, 200],
      { duration: 0.25 },
      null
    );
    const slow = startCameraTween(
      [0, 0, 800],
      [500, 500, 200],
      { duration: 2 },
      null
    );
    expect(settle(quick)).toBeLessThan(settle(slow));
  });
});

describe("retargeting", () => {
  it("carries velocity forward when the new target lies the same way", () => {
    const first = startCameraTween([0, 0, 800], [1000, 0, 800], {}, null);
    for (let i = 0; i < 10; i += 1) stepCameraTween(first, 1 / 60);
    expect(first.spring.velocity).toBeGreaterThan(0);

    // Still heading right, just further.
    const retargeted = startCameraTween(
      currentView(first),
      [2000, 0, 800],
      {},
      first
    );
    expect(retargeted.spring.value).toBe(0);
    expect(retargeted.spring.velocity).toBeGreaterThan(0);
  });

  it("starts from rest when a short move reverses direction", () => {
    // Short relative to the viewport, so the path is nearly pure translation
    // with no zoom excursion to share.
    const first = startCameraTween([0, 0, 800], [100, 0, 800], {}, null);
    for (let i = 0; i < 6; i += 1) stepCameraTween(first, 1 / 60);
    expect(first.spring.velocity).toBeGreaterThan(0);

    const reversed = startCameraTween(
      currentView(first),
      [-100, 0, 800],
      {},
      first
    );
    // The old velocity projects negatively onto the new path's tangent, and a
    // 1-D path parameter cannot run backwards.
    expect(reversed.spring.velocity).toBe(0);
  });

  it("keeps velocity when a long move reverses, because both pull back first", () => {
    // Van Wijk paths for distant viewports begin by zooming out. Two such
    // paths share that opening, so reversing direction is still continuous
    // motion — the camera keeps rising, then travels the other way.
    const first = startCameraTween([0, 0, 800], [20000, 0, 800], {}, null);
    for (let i = 0; i < 10; i += 1) stepCameraTween(first, 1 / 60);

    const reversed = startCameraTween(
      currentView(first),
      [-20000, 0, 800],
      {},
      first
    );
    expect(reversed.spring.velocity).toBeGreaterThan(0);
  });

  it("still settles at the new target after a retarget", () => {
    const first = startCameraTween([0, 0, 800], [1000, 0, 800], {}, null);
    for (let i = 0; i < 10; i += 1) stepCameraTween(first, 1 / 60);
    const second = startCameraTween(
      currentView(first),
      [300, 400, 150],
      {},
      first
    );
    settle(second);
    expect(currentView(second)[0]).toBeCloseTo(300, 3);
    expect(currentView(second)[1]).toBeCloseTo(400, 3);
    expect(currentView(second)[2]).toBeCloseTo(150, 3);
  });
});

describe("perceptualTangent", () => {
  it("is a unit vector", () => {
    const t = perceptualTangent([0, 0, 100], [50, 20, 200]);
    expect(Math.hypot(t[0], t[1], t[2])).toBeCloseTo(1, 9);
  });

  it("measures zoom logarithmically, so equal ratios travel equally", () => {
    // 100 -> 200 and 200 -> 400 are the same perceptual move.
    const a = perceptualTangent([0, 0, 100], [0, 0, 200]);
    const b = perceptualTangent([0, 0, 200], [0, 0, 400]);
    expect(a).toEqual(b);
  });

  it("is zero for no movement", () => {
    expect(perceptualTangent([5, 5, 100], [5, 5, 100])).toEqual([0, 0, 0]);
  });
});
