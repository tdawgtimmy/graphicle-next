import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import {
  useCamera,
  type UseCameraOptions,
} from "@/components/canvas/use-camera";

beforeAll(() => {
  // jsdom implements neither of these, and the hook calls both.
  Element.prototype.setPointerCapture ??= vi.fn();
  Element.prototype.releasePointerCapture ??= vi.fn();
});

function Harness(options: UseCameraOptions = {}) {
  const { transform, containerProps } = useCamera(options);
  return (
    <div {...containerProps} data-testid="viewport">
      {`${transform.x},${transform.y},${transform.k}`}
    </div>
  );
}

const viewport = () => screen.getByTestId("viewport");
const camera = () => viewport().textContent;
const cursor = () => viewport().style.cursor;

const holdSpace = () => fireEvent.keyDown(window, { code: "Space" });
const releaseSpace = () => fireEvent.keyUp(window, { code: "Space" });

describe("useCamera", () => {
  it("registers wheel as a non-passive listener so preventDefault works", () => {
    // React attaches its own `onWheel` passively, which would make the
    // preventDefault below a silent no-op and let the page scroll while the
    // canvas zooms. This asserts we bypassed React for that one listener.
    // React attaches its own passive wheel listener to the test container, so
    // record the target of each registration to identify ours.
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
    expect(ours?.options).toEqual({ passive: false });

    // fireEvent returns false when the event was cancelled.
    expect(fireEvent.wheel(viewport(), { deltaY: -500 })).toBe(false);
  });

  it("zooms about the pointer", () => {
    render(<Harness />);
    // jsdom reports a zero rect, so client coords are container coords.
    fireEvent.wheel(viewport(), { deltaY: -500, clientX: 100, clientY: 100 });

    // k doubles, and the layout point under (100, 100) stays under it.
    expect(camera()).toBe("-100,-100,2");
  });

  it("clamps zoom to its bounds", () => {
    render(<Harness maxZoom={4} />);
    for (let i = 0; i < 5; i += 1) {
      fireEvent.wheel(viewport(), { deltaY: -500, clientX: 0, clientY: 0 });
    }
    expect(camera()).toBe("0,0,4");
  });

  it("does not pan on drag unless the spacebar is held", () => {
    render(<Harness />);
    fireEvent.pointerDown(viewport(), { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(viewport(), {
      pointerId: 1,
      clientX: 120,
      clientY: 90,
    });
    fireEvent.pointerUp(viewport(), { pointerId: 1 });

    expect(camera()).toBe("0,0,1");
    expect(cursor()).toBe("");
  });

  it("pans while space is held, and tracks the cursor through the gesture", () => {
    render(<Harness />);
    expect(cursor()).toBe("");

    holdSpace();
    expect(cursor()).toBe("grab");

    fireEvent.pointerDown(viewport(), { pointerId: 1, clientX: 0, clientY: 0 });
    expect(cursor()).toBe("grabbing");

    fireEvent.pointerMove(viewport(), {
      pointerId: 1,
      clientX: 120,
      clientY: 90,
    });
    expect(camera()).toBe("120,90,1");

    fireEvent.pointerUp(viewport(), { pointerId: 1 });
    expect(cursor()).toBe("grab");

    releaseSpace();
    expect(cursor()).toBe("");
  });

  it("ends the pan when space is released mid-drag", () => {
    render(<Harness />);
    holdSpace();
    fireEvent.pointerDown(viewport(), { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(viewport(), {
      pointerId: 1,
      clientX: 10,
      clientY: 10,
    });
    expect(camera()).toBe("10,10,1");

    releaseSpace();
    fireEvent.pointerMove(viewport(), {
      pointerId: 1,
      clientX: 300,
      clientY: 200,
    });

    expect(camera()).toBe("10,10,1");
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
});
