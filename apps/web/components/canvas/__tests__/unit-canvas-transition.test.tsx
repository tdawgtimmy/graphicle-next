import * as React from "react";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UnitCanvas } from "@/components/canvas/unit-canvas";
import type { UnitCanvasTransform } from "@/components/canvas/types";

/**
 * Camera behaviour that does not need a GPU.
 *
 * jsdom has no WebGL, so deck.gl never starts and nothing is drawn — but the
 * label layer is plain SVG positioned from the camera, which makes label
 * positions a faithful readout of where the camera is. The flight itself is
 * deck.gl's to run: see `camera-tween.test.ts` for the path maths, and
 * Storybook for the animation.
 */

const VIEWPORT = { width: 800, height: 600 };
const labels = [{ x: 100, y: 100, text: "Cluster" }];
const positions = new Float32Array([100, 100]);
const radii = new Float32Array([5]);
const colors = new Uint8ClampedArray([255, 0, 0, 255]);

let now = 0;
let frameCallbacks: Array<(time: number) => void> = [];

/** Advances the component's flight loop by `frames` at 60fps. */
function advance(frames: number) {
  for (let i = 0; i < frames; i += 1) {
    now += 1000 / 60;
    const pending = frameCallbacks;
    frameCallbacks = [];
    act(() => {
      for (const callback of pending) callback(now);
    });
  }
}

beforeEach(() => {
  now = 0;
  frameCallbacks = [];
  vi.stubGlobal("requestAnimationFrame", (cb: (time: number) => void) => {
    frameCallbacks.push(cb);
    return frameCallbacks.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.spyOn(performance, "now").mockImplementation(() => now);

  // jsdom implements neither, and the component needs both to have a viewport.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(
    VIEWPORT.width
  );
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(
    VIEWPORT.height
  );
  vi.stubGlobal("matchMedia", () => ({ matches: false }));

  // jsdom has no WebGL. Returning null lets regl fail cleanly instead of
  // logging a "not implemented" notice for every render.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function renderCanvas(transform: UnitCanvasTransform, transition?: number) {
  return render(
    <UnitCanvas
      positions={positions}
      radii={radii}
      colors={colors}
      labels={labels}
      transform={transform}
      transition={transition}
    />
  );
}

const labelX = (container: HTMLElement) =>
  Number(container.querySelector("text")?.getAttribute("x"));

describe("camera transition", () => {
  it("jumps immediately with no transition", () => {
    const { container, rerender } = renderCanvas({ x: 0, y: 0, k: 1 });
    expect(labelX(container)).toBe(100);

    rerender(
      <UnitCanvas
        positions={positions}
        radii={radii}
        colors={colors}
        labels={labels}
        transform={{ x: 400, y: 0, k: 1 }}
      />
    );
    expect(labelX(container)).toBe(500);
  });

  it("does not show the destination on the frame the transition starts", () => {
    // The regression this guards: React renders the labels at the destination,
    // and the camera only catches up on the first animation frame. Frame zero
    // has to be applied synchronously, before paint.
    const { container, rerender } = renderCanvas({ x: 0, y: 0, k: 1 });
    rerender(
      <UnitCanvas
        positions={positions}
        radii={radii}
        colors={colors}
        labels={labels}
        transform={{ x: 400, y: 0, k: 1 }}
        transition={1000}
      />
    );
    expect(labelX(container)).toBeCloseTo(100, 3);
  });

  it("tracks the camera on repeated cuts", () => {
    const { container, rerender } = renderCanvas({ x: 0, y: 0, k: 1 });
    for (const [x, expected] of [
      [200, 300],
      [-50, 50],
      [0, 100],
    ] as const) {
      rerender(
        <UnitCanvas
          positions={positions}
          radii={radii}
          colors={colors}
          labels={labels}
          transform={{ x, y: 0, k: 1 }}
        />
      );
      expect(labelX(container)).toBe(expected);
    }
  });

  it("scales label positions with zoom", () => {
    const { container } = renderCanvas({ x: 0, y: 0, k: 2 });
    // The label sits at layout (100, 100); at 2x with no pan that is (200, 200).
    expect(labelX(container)).toBe(200);
  });
  it("moves gradually and settles at the destination", () => {
    const { container, rerender } = renderCanvas({ x: 0, y: 0, k: 1 });
    rerender(
      <UnitCanvas
        positions={positions}
        radii={radii}
        colors={colors}
        labels={labels}
        transform={{ x: 400, y: 0, k: 1 }}
        transition={500}
      />
    );

    advance(12);
    const midway = labelX(container);
    expect(midway).toBeGreaterThan(100);
    expect(midway).toBeLessThan(500);

    advance(60);
    expect(labelX(container)).toBeCloseTo(500, 0);
  });

  it("retargets from where it is rather than restarting", () => {
    const { container, rerender } = renderCanvas({ x: 0, y: 0, k: 1 });
    const fly = (x: number) =>
      rerender(
        <UnitCanvas
          positions={positions}
          radii={radii}
          colors={colors}
          labels={labels}
          transform={{ x, y: 0, k: 1 }}
          transition={500}
        />
      );

    fly(400);
    advance(12);
    const interrupted = labelX(container);
    expect(interrupted).toBeGreaterThan(100);

    fly(800);
    // Continues from where it had got to, with no snap back to the start.
    expect(labelX(container)).toBeCloseTo(interrupted, 0);

    advance(60);
    expect(labelX(container)).toBeCloseTo(900, 0);
  });

  it("cuts straight to the target under prefers-reduced-motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { container, rerender } = renderCanvas({ x: 0, y: 0, k: 1 });
    rerender(
      <UnitCanvas
        positions={positions}
        radii={radii}
        colors={colors}
        labels={labels}
        transform={{ x: 400, y: 0, k: 1 }}
        transition={500}
      />
    );
    expect(labelX(container)).toBe(500);
  });
});
