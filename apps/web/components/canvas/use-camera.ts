"use client";

import * as React from "react";
import { select } from "d3-selection";
import {
  zoom as d3Zoom,
  zoomIdentity,
  zoomTransform,
  type D3ZoomEvent,
  type ZoomBehavior,
} from "d3-zoom";

import type { UnitCanvasTransform } from "@/components/canvas/types";

type UseCameraOptions = {
  /** Camera to start at. Only read on the first render. */
  initial?: UnitCanvasTransform;
  /** Zoom bounds. */
  minZoom?: number;
  maxZoom?: number;
  /**
   * Multiplier over d3-zoom's wheel response. 1 leaves it alone.
   */
  zoomSensitivity?: number;
  /**
   * Layout-space bounds the viewport may not pan beyond, as
   * `[[x0, y0], [x1, y1]]`. Without it the content can be panned off screen
   * with no way back.
   */
  translateExtent?: [[number, number], [number, number]];
};

type UseCameraResult = {
  /** Pass straight to `<UnitCanvas transform={…} />`. */
  transform: UnitCanvasTransform;
  /**
   * Set the camera directly — for a zoom control, a "reset view" button, or an
   * AI-issued move. Gestures write through the same state, so anything here
   * composes with them.
   */
  setTransform: React.Dispatch<React.SetStateAction<UnitCanvasTransform>>;
  /** The pan modifier is held: a drag would pan. */
  panReady: boolean;
  /** A pan drag is in progress. */
  panning: boolean;
  /** Spread onto the element the canvas fills. */
  containerProps: {
    ref: React.RefObject<HTMLDivElement | null>;
    style: React.CSSProperties;
  };
};

const DEFAULT_TRANSFORM: UnitCanvasTransform = { x: 0, y: 0, k: 1 };
const UNBOUNDED: [[number, number], [number, number]] = [
  [-Infinity, -Infinity],
  [Infinity, Infinity],
];

/**
 * d3-zoom's own wheel response, scaled.
 *
 * Reproduced rather than replaced so the `deltaMode` and `ctrlKey` handling
 * survives: Firefox reports wheel deltas in lines (`deltaMode 1`, ~3 per notch
 * rather than ~100), and a macOS trackpad pinch arrives as ctrl+wheel with much
 * smaller deltas. Getting either wrong makes zooming unusable on that input.
 */
function wheelDelta(event: WheelEvent, sensitivity: number): number {
  const modeScale = event.deltaMode === 1 ? 0.05 : event.deltaMode ? 1 : 0.002;
  return -event.deltaY * modeScale * (event.ctrlKey ? 10 : 1) * sensitivity;
}

/**
 * Pan and zoom for a unit canvas, over `d3-zoom`.
 *
 * Panning is held behind the spacebar the way Figma and Illustrator do it,
 * leaving the canvas proper free for selection gestures. The cursor tracks the
 * gesture: an open hand while space is held, a closed one while dragging.
 *
 * The camera lives here rather than inside `<UnitCanvas />` on purpose — the
 * component stays presentational and takes the transform as a prop, so a UI
 * control or an AI-issued move drives the camera through exactly the same
 * `setTransform` a gesture does.
 *
 * d3-zoom keeps its own transform on the DOM node (`__zoom`). That is a second
 * writer, so this hook owns reconciling the two in one place: gestures flow out
 * through `setTransform`, and anything set from outside is pushed back into
 * d3 by the effect below. Callers never see either half.
 */
function useCamera({
  initial,
  minZoom = 0.1,
  maxZoom = 40,
  zoomSensitivity = 1,
  translateExtent = UNBOUNDED,
}: UseCameraOptions = {}): UseCameraResult {
  const ref = React.useRef<HTMLDivElement>(null);
  const behaviorRef = React.useRef<ZoomBehavior<
    HTMLDivElement,
    unknown
  > | null>(null);
  const [transform, setTransform] = React.useState<UnitCanvasTransform>(
    initial ?? DEFAULT_TRANSFORM
  );
  const [panReady, setPanReady] = React.useState(false);
  const [panning, setPanning] = React.useState(false);

  // Read by d3's filter, which is called synchronously during an event and so
  // must see the current value rather than the one captured at attach time.
  const panReadyRef = React.useRef(panReady);
  React.useEffect(() => {
    panReadyRef.current = panReady;
  }, [panReady]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) return;
      // Space would otherwise scroll the page out from under the canvas.
      event.preventDefault();
      setPanReady(true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;
      setPanReady(false);
    };
    // Losing focus mid-hold never delivers the keyup, so clear on the way out.
    const onBlur = () => setPanReady(false);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  React.useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const selection = select(element);

    const behavior = d3Zoom<HTMLDivElement, unknown>()
      .scaleExtent([minZoom, maxZoom])
      .translateExtent(translateExtent)
      .wheelDelta((event: WheelEvent) => wheelDelta(event, zoomSensitivity))
      .filter((event: Event) => {
        if ((event as MouseEvent).button) return false;
        // Wheel and trackpad pinch always zoom.
        if (event.type === "wheel") return true;
        // One finger belongs to selection; two are a pinch.
        if (event.type === "touchstart") {
          return ((event as TouchEvent).touches?.length ?? 0) > 1;
        }
        // A mouse drag pans only while the modifier is held.
        return panReadyRef.current;
      })
      .on("zoom", (event: D3ZoomEvent<HTMLDivElement, unknown>) => {
        const next = event.transform;
        setTransform({ x: next.x, y: next.y, k: next.k });
      })
      .on("start", (event: D3ZoomEvent<HTMLDivElement, unknown>) => {
        // Wheel gestures emit start/end too, but they are not a drag.
        if (event.sourceEvent && event.sourceEvent.type !== "wheel") {
          setPanning(true);
        }
      })
      .on("end", () => setPanning(false));

    selection.call(behavior);
    // Double-click belongs to the canvas, not the camera.
    selection.on("dblclick.zoom", null);
    behaviorRef.current = behavior;

    return () => {
      selection.on(".zoom", null);
      behaviorRef.current = null;
    };
  }, [minZoom, maxZoom, zoomSensitivity, translateExtent]);

  // Push anything set from outside back into d3, so its internal transform and
  // this state never drift. Gesture-driven changes arrive here already equal
  // and fall out at the guard.
  React.useEffect(() => {
    const element = ref.current;
    const behavior = behaviorRef.current;
    if (!element || !behavior) return;
    const current = zoomTransform(element);
    if (
      current.x === transform.x &&
      current.y === transform.y &&
      current.k === transform.k
    ) {
      return;
    }
    select(element).call(
      behavior.transform,
      zoomIdentity.translate(transform.x, transform.y).scale(transform.k)
    );
  }, [transform]);

  const containerProps = React.useMemo(
    () => ({
      ref,
      style: {
        // Without this, touch drags scroll the page instead of reaching d3.
        touchAction: "none" as const,
        // `panning` wins over `panReady`: d3 checks the modifier only when a
        // gesture starts, so a drag continues after space is released and
        // should keep looking like one.
        cursor: panning ? "grabbing" : panReady ? "grab" : undefined,
      },
    }),
    [panReady, panning]
  );

  return { transform, setTransform, panReady, panning, containerProps };
}

export { useCamera };
export type { UseCameraOptions, UseCameraResult };
