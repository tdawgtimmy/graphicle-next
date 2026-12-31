"use client";

import * as React from "react";

import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";
import type { Selection } from "@/components/ui/scented/selection";
import type { ScentScaleFactory } from "@/components/ui/scented/scent-scale";

type LabelPosition = "inline" | "above" | "left";

/** Props every scented filter shares. */
interface ScentedFilterProps<Value> {
  /** Names what is being filtered. */
  label: string;
  /** Where the label sits. @default "inline" */
  labelPosition?: LabelPosition;
  items: readonly Value[];
  getItemScent: (item: Value) => number;
  getItemLabel?: (item: Value) => string;
  /** Maps scents to bar lengths. Defaults to zero-based linear. */
  scale?: ScentScaleFactory;
  /** Whether to order items by scent, highest first. @default true */
  orderByScent?: boolean;
  /** Whether to show each item's count. @default true */
  showCounts?: boolean;
  /**
   * Whether choosing nothing produces `{ type: "all" }` rather than an empty
   * list of values. @default true
   */
  emptyMeansAll?: boolean;
  value?: Selection<Value>;
  defaultValue?: Selection<Value>;
  onValueChange?: (value: Selection<Value>) => void;
  disabled?: boolean;
  /** Applied to the control itself, e.g. to set its width. */
  className?: string;
}

/** Stands for the "All" / "None" row inside the single-selection widgets. */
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
