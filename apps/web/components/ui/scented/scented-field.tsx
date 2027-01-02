"use client";

import * as React from "react";

import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";
import type { Selection } from "@/components/ui/scented/selection";
import type { ScentScaleFactory } from "@/components/ui/scented/scent-scale";
import type { ItemCallback } from "@/components/ui/scented/use-scented-items";

type LabelPosition = "inline" | "above" | "left";

/** Props every scented filter shares. */
interface ScentedFilterProps<Value> {
  /** Names what is being filtered. */
  label: string;
  /** Where the label sits. @default "inline" */
  labelPosition?: LabelPosition;
  /** Every option, including any that other filters have emptied. */
  items: readonly Value[];
  /**
   * The count shown for an option, which also sets the length of its bar.
   * Called like an array's `map` callback, over `items`.
   * An option scoring 0 is listed last and disabled, and stays selected if it already was.
   */
  getItemScent: ItemCallback<Value, number>;
  /**
   * The text for an option.
   * `index` is the option's position in `items`, however the options are listed.
   * It is -1 for a selected value that is not in `items`.
   * @default String(item)
   */
  getItemLabel?: ItemCallback<Value, string>;
  /** Maps scents to bar lengths. Defaults to zero-based linear. */
  scale?: ScentScaleFactory;
  /** Whether to order items by scent, highest first. @default true */
  orderByScent?: boolean;
  /** Whether to show each item's count. @default true */
  showCounts?: boolean;
  /** The selection, to control it from outside. */
  value?: Selection<Value>;
  /**
   * The selection to start with.
   * @default { type: "all" }
   */
  defaultValue?: Selection<Value>;
  /** Called with the new selection when it filters differently. */
  onValueChange?: (value: Selection<Value>) => void;
  /** Stops the control from being opened or changed. */
  disabled?: boolean;
  /** Applied to the control itself, e.g. to set its width. */
  className?: string;
}

/** Stands for the "All" row inside the single-selection widgets. */
const RESET = Symbol("reset");
type Reset = typeof RESET;

function emptyText(selection: Selection<unknown>) {
  return selection.type === "all" ? "All" : "None";
}

/** Places the label above or beside a control. Inline labels live inside it. */
function ScentedField({
  label,
  labelPosition,
  labelId,
  controlId,
  children,
}: {
  label: string;
  labelPosition: LabelPosition;
  labelId: string;
  controlId: string;
  children: React.ReactNode;
}) {
  if (labelPosition === "inline") return children;

  return (
    <div
      data-slot="scented-field"
      className={cn(
        "flex gap-1.5",
        labelPosition === "above" ? "flex-col items-start" : "items-center"
      )}
    >
      <Label id={labelId} htmlFor={controlId}>
        {label}
      </Label>
      {children}
    </div>
  );
}

export { emptyText, RESET, ScentedField };
export type { LabelPosition, Reset, ScentedFilterProps };
