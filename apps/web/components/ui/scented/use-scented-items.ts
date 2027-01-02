"use client";

import * as React from "react";

import {
  computeScentRatios,
  type ScentScaleFactory,
} from "@/components/ui/scented/scent-scale";

export type { ScentScaleFactory } from "@/components/ui/scented/scent-scale";

/**
 * A per-item callback, with the signature of an array iteration callback.
 * `index` and `array` refer to the items as passed in, not as ordered or filtered.
 */
export type ItemCallback<Value, Result> = (
  item: Value,
  index: number,
  array: readonly Value[]
) => Result;

export interface ScentEntry {
  /** The item's position in the items as passed in. */
  index: number;
  scent: number;
  ratio: number;
}

/**
 * Computes each item's scent exactly once (not per sort comparison, per
 * extent call, and per render), then reuses the precomputed values for
 * ordering and lookup. See `notes/scented-combobox.md`.
 */
export function useScentedItems<Value>(
  items: readonly Value[],
  getItemScent: ItemCallback<Value, number>,
  scale?: ScentScaleFactory,
  orderByScent = true
) {
  return React.useMemo(() => {
    const scents = items.map(getItemScent);
    const toRatio = computeScentRatios(scents, scale);

    const scentByItem = new Map<Value, ScentEntry>();
    items.forEach((item, i) => {
      const scent = scents[i];
      scentByItem.set(item, { index: i, scent, ratio: toRatio(scent) });
    });

    const ranked = orderByScent
      ? [...items].sort(
          (a, b) => scentByItem.get(b)!.scent - scentByItem.get(a)!.scent
        )
      : items;
    // Options that can't be picked go last. The sort is stable, so each group
    // keeps the order it had.
    const isEmptied = (item: Value) => scentByItem.get(item)!.scent === 0;
    const orderedItems = [...ranked].sort(
      (a, b) => Number(isEmptied(a)) - Number(isEmptied(b))
    );

    return { orderedItems, scentByItem };
  }, [items, getItemScent, scale, orderByScent]);
}

/**
 * Binds `getItemLabel` to `items`, so that a label can be asked for by item alone, in any order.
 * A selected value that is missing from `items` gets an index of -1, as from `indexOf`.
 */
export function bindItemLabel<Value>(
  getItemLabel: ItemCallback<Value, string>,
  items: readonly Value[],
  scentByItem: ReadonlyMap<Value, ScentEntry>
) {
  return (item: Value) =>
    getItemLabel(item, scentByItem.get(item)?.index ?? -1, items);
}
