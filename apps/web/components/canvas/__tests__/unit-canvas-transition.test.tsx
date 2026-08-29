import * as React from "react";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UnitCanvas } from "@/components/canvas/unit-canvas";
import type { UnitCanvasTransform } from "@/components/canvas/types";

/**
 * Exercises the camera transition through the component itself.
 *
 * jsdom has no WebGL, so regl fails to start and the canvas draws nothing —
 * but the camera path, the spring, and the label layer are all independent of
 * it. Label positions are therefore a faithful readout of the camera actually
 * on screen, frame by frame.
 */

const VIEWPORT = { width: 800, height: 600 };
const labels = [{ x: 100, y: 100, text: "Cluster" }];
const positions = new Float32Array([100, 100]);
const radii = new Float32Array([5]);
const colors = new Uint8ClampedArray([255, 0, 0, 255]);

let now = 0;
let frameCallbacks: Array<(time: number) => void> = [];

/** Advances the animation loop by `frames` at 60fps. */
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

  vi.stubGlobal("requestAnimationFrame", (callback: (time: number) => void) => {
    frameCallbacks.push(callback);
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

function renderCanvas(transform: UnitCanvasTransform, transition?: object) {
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
        transition={{ duration: 1 }}
      />
    );
    expect(labelX(container)).toBeCloseTo(100, 3);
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
        transition={{ duration: 0.5 }}
      />
    );

    advance(10);
    const midway = labelX(container);
    expect(midway).toBeGreaterThan(100);
    expect(midway).toBeLessThan(500);

    advance(150);
    expect(labelX(container)).toBeCloseTo(500, 1);
  });

  it("skips the animation under prefers-reduced-motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { container, rerender } = renderCanvas({ x: 0, y: 0, k: 1 });
    rerender(
      <UnitCanvas
        positions={positions}
        radii={radii}
        colors={colors}
        labels={labels}
        transform={{ x: 400, y: 0, k: 1 }}
        transition={{ duration: 1 }}
      />
    );
    expect(labelX(container)).toBe(500);
  });

  it("retargets from where it is rather than restarting", () => {
    const { container, rerender } = renderCanvas({ x: 0, y: 0, k: 1 });
    rerender(
      <UnitCanvas
        positions={positions}
        radii={radii}
        colors={colors}
        labels={labels}
        transform={{ x: 400, y: 0, k: 1 }}
        transition={{ duration: 0.5 }}
      />
    );
    advance(10);
    const interrupted = labelX(container);

    rerender(
      <UnitCanvas
        positions={positions}
        radii={radii}
        colors={colors}
        labels={labels}
        transform={{ x: 800, y: 0, k: 1 }}
        transition={{ duration: 0.5 }}
      />
    );
    // Continues from where it had got to, with no snap back to the start.
    expect(labelX(container)).toBeCloseTo(interrupted, 0);

    advance(150);
    expect(labelX(container)).toBeCloseTo(900, 1);
  });
});
