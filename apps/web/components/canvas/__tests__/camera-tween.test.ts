import { describe, expect, it } from "vitest";

import {
  createCameraFlight,
  fromView,
  toView,
} from "@/components/canvas/camera-tween";

const WIDTH = 800;
const HEIGHT = 600;
const HERE = { x: 0, y: 0, k: 1 };

describe("toView / fromView", () => {
  it("round-trips a transform", () => {
    const transform = { x: -120, y: 45, k: 2.5 };
    const back = fromView(toView(transform, WIDTH, HEIGHT), WIDTH, HEIGHT);
    expect(back.x).toBeCloseTo(transform.x, 6);
    expect(back.y).toBeCloseTo(transform.y, 6);
    expect(back.k).toBeCloseTo(transform.k, 6);
  });

  it("puts the view centre at the middle of the viewport", () => {
    const transform = fromView([100, 50, 400], WIDTH, HEIGHT);
    expect(100 * transform.k + transform.x).toBeCloseTo(WIDTH / 2, 6);
    expect(50 * transform.k + transform.y).toBeCloseTo(HEIGHT / 2, 6);
  });
});

describe("createCameraFlight", () => {
  const flightTo = (to: { x: number; y: number; k: number }, duration = 1000) =>
    createCameraFlight(HERE, to, WIDTH, HEIGHT, duration);

  it("lands exactly on the endpoints", () => {
    const to = { x: -3000, y: -1200, k: 4 };
    const flight = flightTo(to);

    const start = flight.at(0);
    expect(start.x).toBeCloseTo(HERE.x, 3);
    expect(start.k).toBeCloseTo(HERE.k, 6);

    const end = flight.at(1000);
    expect(end.x).toBeCloseTo(to.x, 3);
    expect(end.y).toBeCloseTo(to.y, 3);
    expect(end.k).toBeCloseTo(to.k, 6);
  });

  it("clamps past the duration rather than overshooting", () => {
    const to = { x: -3000, y: -1200, k: 4 };
    const flight = flightTo(to);
    expect(flight.at(99999).k).toBeCloseTo(to.k, 6);
    expect(flight.at(-50).k).toBeCloseTo(HERE.k, 6);
  });

  it("pulls back between distant viewports rather than slewing across", () => {
    // The Van Wijk signature: a move between viewports that do not overlap
    // zooms out on the way. Linear interpolation would hold k at 4 throughout.
    const zoomedIn = { x: 0, y: 0, k: 4 };
    const farAway = { x: -160000, y: 0, k: 4 };
    const flight = createCameraFlight(zoomedIn, farAway, WIDTH, HEIGHT, 1000);
    expect(flight.at(500).k).toBeLessThan(zoomedIn.k / 2);
  });

  it("does not pull back when the move is small", () => {
    const flight = flightTo({ x: -100, y: 0, k: 1 });
    const midway = flight.at(500);
    expect(midway.k).toBeCloseTo(1, 1);
    expect(midway.x).toBeLessThan(0);
    expect(midway.x).toBeGreaterThan(-100);
  });

  it("moves the view centre monotonically along the path", () => {
    // The transform's own x is *not* monotonic on a path that zooms out —
    // pulling back raises x even as the centre travels. The view centre is the
    // thing that moves steadily.
    const flight = flightTo({ x: -1000, y: 0, k: 1 });
    const centres = [0, 250, 500, 750, 1000].map(
      (t) => toView(flight.at(t), WIDTH, HEIGHT)[0]
    );
    for (let i = 1; i < centres.length; i += 1) {
      expect(centres[i]).toBeGreaterThan(centres[i - 1]);
    }
  });

  it("eases in and out rather than moving linearly", () => {
    const flight = flightTo({ x: -1000, y: 0, k: 1 });
    const travelled = (t: number) =>
      toView(flight.at(t), WIDTH, HEIGHT)[0] - toView(HERE, WIDTH, HEIGHT)[0];
    // A cubic in-out covers well under a quarter of the path in the first
    // quarter of the time, and is symmetric about the midpoint.
    expect(travelled(250)).toBeLessThan(travelled(1000) * 0.25);
    expect(travelled(500)).toBeCloseTo(travelled(1000) / 2, 0);
  });
});
