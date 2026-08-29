"use client";

import * as React from "react";

import type { UnitCanvasTransform } from "@/components/canvas/unit-canvas";

type UseCameraOptions = {
  /** Camera to start at. Only read on the first render. */
  initial?: UnitCanvasTransform;
  /** Zoom bounds. */
  minZoom?: number;
  maxZoom?: number;
  /**
   * Wheel delta needed to double the zoom. Larger is slower.
   */
  zoomSensitivity?: number;
};

type UseCameraResult = {
  /** Pass straight to `<UnitCanvas transform={…} />`. */
  transform: UnitCanvasTransform;
  /**
   * Set the camera directly — for a zoom control, a "reset view" button, or an
   * AI-issued move. Gestures write through this too, so anything here composes
   * with them.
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
    onPointerDown: React.PointerEventHandler<HTMLDivElement>;
    onPointerMove: React.PointerEventHandler<HTMLDivElement>;
    onPointerUp: React.PointerEventHandler<HTMLDivElement>;
    onPointerCancel: React.PointerEventHandler<HTMLDivElement>;
  };
};

const DEFAULT_TRANSFORM: UnitCanvasTransform = { x: 0, y: 0, k: 1 };

/**
 * Pan and zoom for a unit canvas.
 *
 * Panning is held behind the spacebar the way Figma and Illustrator do it,
 * leaving the canvas proper free for selection gestures. The cursor tracks the
 * gesture: an open hand while space is held, a closed one while dragging.
 *
 * The camera lives here rather than inside `<UnitCanvas />` on purpose — the
 * component stays presentational and takes the transform as a prop, so a UI
 * control or an AI-issued move drives the camera through exactly the same
 * `setTransform` a gesture does.
 */
function useCamera({
  initial,
  minZoom = 0.1,
  maxZoom = 40,
  zoomSensitivity = 500,
}: UseCameraOptions = {}): UseCameraResult {
  const ref = React.useRef<HTMLDivElement>(null);
  const [transform, setTransform] = React.useState<UnitCanvasTransform>(
    initial ?? DEFAULT_TRANSFORM
  );
  const [panReady, setPanReady] = React.useState(false);
  const [panning, setPanning] = React.useState(false);
  const dragRef = React.useRef<{ x: number; y: number } | null>(null);

  const endDrag = React.useCallback(() => {
    dragRef.current = null;
    setPanning(false);
  }, []);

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
      // Letting go of space ends the pan, even mid-drag.
      endDrag();
    };
    // Losing focus mid-hold never delivers the keyup, so clear on the way out.
    const onBlur = () => {
      setPanReady(false);
      endDrag();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [endDrag]);

  // Wheel is attached natively rather than through React's `onWheel`. React
  // registers wheel, touchstart, and touchmove as *passive* listeners on the
  // root container, so `preventDefault()` inside `onWheel` is silently a no-op
  // and the page scrolls underneath while the canvas zooms.
  React.useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const bounds = element.getBoundingClientRect();
      const pointerX = event.clientX - bounds.left;
      const pointerY = event.clientY - bounds.top;
      setTransform((previous) => {
        const k = Math.min(
          maxZoom,
          Math.max(
            minZoom,
            previous.k * Math.pow(2, -event.deltaY / zoomSensitivity)
          )
        );
        // Keep the layout point under the cursor pinned to the cursor.
        const scale = k / previous.k;
        return {
          k,
          x: pointerX - (pointerX - previous.x) * scale,
          y: pointerY - (pointerY - previous.y) * scale,
        };
      });
    };

    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [minZoom, maxZoom, zoomSensitivity]);

  const onPointerDown = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!panReady) return;
      dragRef.current = { x: event.clientX, y: event.clientY };
      setPanning(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [panReady]
  );

  const onPointerMove = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      dragRef.current = { x: event.clientX, y: event.clientY };
      setTransform((previous) => ({
        ...previous,
        x: previous.x + dx,
        y: previous.y + dy,
      }));
    },
    []
  );

  const onPointerUp = React.useCallback(() => endDrag(), [endDrag]);

  const containerProps = React.useMemo(
    () => ({
      ref,
      style: {
        // Without this, touch drags scroll the page instead of panning.
        touchAction: "none" as const,
        cursor: panReady ? (panning ? "grabbing" : "grab") : undefined,
      },
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: onPointerUp,
    }),
    [panReady, panning, onPointerDown, onPointerMove, onPointerUp]
  );

  return { transform, setTransform, panReady, panning, containerProps };
}

export { useCamera };
export type { UseCameraOptions, UseCameraResult };
