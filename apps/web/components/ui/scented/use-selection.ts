"use client";

import * as React from "react";

import {
  isSameSelection,
  type Selection,
} from "@/components/ui/scented/selection";

/**
 * Controlled or uncontrolled `Selection` state, "all" by default. `commit`
 * reports a change only when the new selection filters differently, so linked
 * views don't transition for nothing.
 */
export function useSelection<Value>({
  value,
  defaultValue = { type: "all" },
  onValueChange,
}: {
  value?: Selection<Value>;
  defaultValue?: Selection<Value>;
  onValueChange?: (value: Selection<Value>) => void;
}) {
  const [uncontrolled, setUncontrolled] =
    React.useState<Selection<Value>>(defaultValue);
  const selection = value ?? uncontrolled;

  function commit(next: Selection<Value>) {
    if (isSameSelection(selection, next)) return;
    setUncontrolled(next);
    onValueChange?.(next);
  }

  return [selection, commit] as const;
}
