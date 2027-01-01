import * as React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import {
  useCamera,
  type UseCameraOptions,
} from "@/components/canvas/use-camera";

function Harness(options: UseCameraOptions = {}) {
  const { transform, containerProps } = useCamera(options);
  return (
    <div {...containerProps} data-testid="viewport">
      {`${Math.round(transform.x)},${Math.round(transform.y)},${transform.k.toFixed(3)}`}
    </div>
  );
}

const viewport = () => screen.getByTestId("viewport");
const camera = () => viewport().textContent;
const zoom = () => Number(camera()?.split(",")[2]);
const cursor = () => viewport().style.cursor;

const holdSpace = () => fireEvent.keyDown(window, { code: "Space" });
const releaseSpace = () => fireEvent.keyUp(window, { code: "Space" });

/**
 * d3-drag reads `event.view` to suppress native drag behaviour, and
 * fireEvent omits it by default. The continuation binds to the window, not the
 * element.
 */
/**
 * d3-drag reads `event.view` to suppress native drag behaviour, and fireEvent
 * omits it. Passing it through the constructor trips jsdom's brand check under
 * vitest, so it is attached afterwards — d3 only ever reads `view.document`.
 */
function mouseEvent(type: string, init: MouseEventInit = {}) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  Object.defineProperty(event, "view", { value: globalThis.window });
  return event;
}

const dragStart = (x: number, y: number) =>
  act(() => {
    viewport().dispatchEvent(
      mouseEvent("mousedown", { clientX: x, clientY: y })
    );
  });
// d3 binds the continuation to the window; events on document bubble there.
const dragTo = (x: number, y: number) =>
  act(() => {
    document.dispatchEvent(mouseEvent("mousemove", { clientX: x, clientY: y }));
  });
const dragEnd = () =>
  act(() => {
    document.dispatchEvent(mouseEvent("mouseup"));
  });

afterEach(async () => {
  vi.restoreAllMocks();
  // d3-drag suppresses the click that ends a drag by attaching a capturing
  // handler to the window, removed on a macrotask. Left pending it swallows
  // the next test's clicks, so let it expire.
  await new Promise((resolve) => setTimeout(resolve, 0));
});

// d3-zoom ends a wheel gesture on a 150ms timer. If the file finishes first,
// jsdom is gone when it fires, and the React update throws "window is not
// defined", failing a run in which every test passed.
afterAll(() => new Promise((resolve) => setTimeout(resolve, 200)));

describe("useCamera wheel handling", () => {
  it("registers wheel as a non-passive listener so preventDefault works", () => {
    // React attaches its own `onWheel` passively, which would make zooming
    // scroll the page underneath. d3-zoom binds its own non-passive listener;
    // this guards the property, whoever provides it.
    const registrations: Array<{ target: EventTarget; options: unknown }> = [];
    const original = HTMLDivElement.prototype.addEventListener;
    const spy = vi
      .spyOn(HTMLDivElement.prototype, "addEventListener")
      .mockImplementation(function (
        this: HTMLDivElement,
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | AddEventListenerOptions
      ) {
        if (type === "wheel") registrations.push({ target: this, options });
        return original.call(this, type, listener, options);
      });

    render(<Harness />);
    spy.mockRestore();

    const ours = registrations.find(({ target }) => target === viewport());
    expect(ours).toMatchObject({ options: { passive: false } });
    expect(fireEvent.wheel(viewport(), { deltaY: -500 })).toBe(false);
  });

  it("zooms about the pointer", () => {
    render(<Harness />);
    // jsdom reports a zero rect, so client coords are container coords.
    fireEvent.wheel(viewport(), { deltaY: -500, clientX: 100, clientY: 100 });
    // k doubles, and the layout point under (100, 100) stays under it.
    expect(camera()).toBe("-100,-100,2.000");
  });

  it("scales line-mode wheel deltas, which Firefox sends", () => {
    // Firefox reports deltaMode 1 with ~3 per notch rather than ~100. Treating
    // that as pixels makes zooming roughly thirty times too slow.
    render(<Harness />);
    fireEvent.wheel(viewport(), { deltaY: -3, deltaMode: 1 });
    expect(zoom()).toBeCloseTo(Math.pow(2, 3 * 0.05), 3);
  });

  it("scales ctrl+wheel, which is how a trackpad pinch arrives", () => {
    render(<Harness />);
    fireEvent.wheel(viewport(), { deltaY: -10, ctrlKey: true });
    expect(zoom()).toBeCloseTo(Math.pow(2, 10 * 0.002 * 10), 3);
  });

  it("applies a sensitivity multiplier", () => {
    render(<Harness zoomSensitivity={2} />);
    fireEvent.wheel(viewport(), { deltaY: -500 });
    expect(zoom()).toBeCloseTo(4, 3);
  });

  it("clamps zoom to its bounds", () => {
    render(<Harness maxZoom={4} />);
    for (let i = 0; i < 5; i += 1) {
      fireEvent.wheel(viewport(), { deltaY: -500 });
    }
    expect(zoom()).toBe(4);
  });
});

describe("useCamera panning", () => {
  it("does not pan on drag unless the spacebar is held", () => {
    render(<Harness />);
    dragStart(0, 0);
    dragTo(120, 90);
    dragEnd();

    expect(camera()).toBe("0,0,1.000");
    expect(cursor()).toBe("");
  });

  it("pans while space is held, and tracks the cursor through the gesture", () => {
    render(<Harness />);
    expect(cursor()).toBe("");

    holdSpace();
    expect(cursor()).toBe("grab");

    dragStart(0, 0);
    expect(cursor()).toBe("grabbing");

    dragTo(120, 90);
    expect(camera()).toBe("120,90,1.000");

    dragEnd();
    expect(cursor()).toBe("grab");

    releaseSpace();
    expect(cursor()).toBe("");
  });

  it("finishes a pan already in progress when space is released", () => {
    // A change from the hand-rolled version, which cancelled mid-drag.
    // d3-zoom consults the modifier only when the gesture starts, which matches
    // Figma: once you are panning, letting go of space does not drop you.
    render(<Harness />);
    holdSpace();
    dragStart(0, 0);
    dragTo(10, 10);
    expect(camera()).toBe("10,10,1.000");

    releaseSpace();
    dragTo(50, 40);
    expect(camera()).toBe("50,40,1.000");
    // Still visibly a drag, even though the modifier is gone.
    expect(cursor()).toBe("grabbing");

    dragEnd();
    expect(cursor()).toBe("");
  });

  it("clears the hold when the window loses focus", () => {
    // Alt-tabbing away never delivers the keyup, which would otherwise leave
    // the canvas stuck in grab state.
    render(<Harness />);
    holdSpace();
    expect(cursor()).toBe("grab");

    fireEvent.blur(window);
    expect(cursor()).toBe("");
  });

  it("keeps the viewport inside translateExtent", () => {
    // Without bounds the content can be panned off screen with no way back.
    render(
      <Harness
        translateExtent={[
          [0, 0],
          [100, 100],
        ]}
      />
    );
    holdSpace();
    dragStart(0, 0);
    dragTo(5000, 5000);
    dragEnd();

    const [x, y] = camera()!.split(",").map(Number);
    expect(x).toBeLessThan(5000);
    expect(y).toBeLessThan(5000);
  });
});

describe("useCamera external control", () => {
  it("stays in step with d3 when the camera is set from outside", () => {
    // d3-zoom keeps its own transform on the node. If the two drift, the next
    // gesture jumps back to whatever d3 still believed.
    function Controlled() {
      const { transform, setTransform, containerProps } = useCamera();
      return (
        <>
          <button
            type="button"
            onClick={() => setTransform({ x: 200, y: 100, k: 2 })}
          >
            fly
          </button>
          <div {...containerProps} data-testid="viewport">
            {`${Math.round(transform.x)},${Math.round(transform.y)},${transform.k.toFixed(3)}`}
          </div>
        </>
      );
    }
    render(<Controlled />);
    fireEvent.click(screen.getByText("fly"));
    expect(camera()).toBe("200,100,2.000");

    // A drag afterwards continues from there rather than snapping to identity.
    holdSpace();
    dragStart(0, 0);
    dragTo(50, 25);
    dragEnd();
    expect(camera()).toBe("250,125,2.000");
  });
});
