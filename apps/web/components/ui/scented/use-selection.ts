"use client";

import * as React from "react";

import {
  isSameSelection,
  toSelection,
  type Selection,
} from "@/components/ui/scented/selection";

/**
 * Controlled or uncontrolled `Selection` state. `commit` reports a change only
 * when the new values filter differently, so linked views don't transition for
 * nothing.
 */
export function useSelection<Value>({
  value,
  defaultValue,
  emptyMeansAll,
  onValueChange,
}: {
  value?: Selection<Value>;
  defaultValue?: Selection<Value>;
  emptyMeansAll: boolean;
  onValueChange?: (value: Selection<Value>) => void;
}) {
  const [uncontrolled, setUncontrolled] = React.useState<Selection<Value>>(
    () => defaultValue ?? toSelection<Value>([], emptyMeansAll)
  );
  const selection = value ?? uncontrolled;

  function commit(values: readonly Value[]) {
    const next = toSelection(values, emptyMeansAll);
    if (isSameSelection(selection, next)) return;
    setUncontrolled(next);
    onValueChange?.(next);
  }

  return [selection, commit] as const;
}
