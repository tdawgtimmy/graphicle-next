import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  bindItemLabel,
  useScentedItems,
} from "@/components/ui/scented/use-scented-items";

const items = ["a", "b", "c"];
const scores = [1, 3, 2];

describe("useScentedItems", () => {
  it("calls getItemScent like a map callback", () => {
    const getItemScent = vi.fn((_item: string, index: number) => scores[index]);

    const { result } = renderHook(() => useScentedItems(items, getItemScent));

    expect(getItemScent.mock.calls).toEqual([
      ["a", 0, items],
      ["b", 1, items],
      ["c", 2, items],
    ]);
    expect(result.current.orderedItems).toEqual(["b", "c", "a"]);
  });

  it("labels an item by its position in items, not in the ordered list", () => {
    const { result } = renderHook(() =>
      useScentedItems(items, (_item, index) => scores[index])
    );
    const labelOf = bindItemLabel(
      (item, index, array) => `${item}:${index}/${array.length}`,
      items,
      result.current.scentByItem
    );

    expect(result.current.orderedItems.map(labelOf)).toEqual([
      "b:1/3",
      "c:2/3",
      "a:0/3",
    ]);
    expect(labelOf("missing")).toBe("missing:-1/3");
  });
});
