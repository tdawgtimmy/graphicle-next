"use client";

import * as React from "react";
import { Select as SelectPrimitive } from "@base-ui/react/select";

import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectItemScent,
  SelectItemScentLabel,
  SelectTrigger,
} from "@/components/ui/select";
import {
  emptyText,
  RESET,
  ScentedField,
  type Reset,
  type ScentedFilterProps,
} from "@/components/ui/scented/scented-field";
import { selectedValues } from "@/components/ui/scented/selection";
import {
  bindItemLabel,
  useScentedItems,
} from "@/components/ui/scented/use-scented-items";
import { useSelection } from "@/components/ui/scented/use-selection";

/** Single selection. For multiple selection, use `ScentedMultiSelect`. */
interface ScentedSelectProps<Value>
  extends
    ScentedFilterProps<Value>,
    Omit<
      SelectPrimitive.Root.Props<unknown>,
      | keyof ScentedFilterProps<Value>
      | "children"
      | "multiple"
      | "itemToStringLabel"
      | "itemToStringValue"
      | "isItemEqualToValue"
    > {}

function ScentedSelect<Value>({
  label,
  labelPosition = "inline",
  items,
  getItemScent,
  getItemLabel = (item) => String(item),
  scale,
  orderByScent = true,
  showCounts = true,
  value,
  defaultValue,
  onValueChange,
  className,
  ...props
}: ScentedSelectProps<Value>) {
  const id = React.useId();
  const labelId = `${id}-label`;

  const [selection, commit] = useSelection({
    value,
    defaultValue,
    onValueChange,
  });
  const selected = selectedValues(selection).at(0);

  const { orderedItems, scentByItem } = useScentedItems(
    items,
    getItemScent,
    scale,
    orderByScent
  );
  const labelOf = bindItemLabel(getItemLabel, items, scentByItem);

  return (
    <ScentedField
      label={label}
      labelPosition={labelPosition}
      labelId={labelId}
      controlId={id}
    >
      <Select<Value | Reset>
        {...props}
        value={selection.type === "all" ? RESET : (selected ?? null)}
        onValueChange={(next) =>
          commit(
            next === RESET || next === null
              ? { type: "all" }
              : { type: "only", values: [next as Value] }
          )
        }
      >
        <SelectTrigger
          id={id}
          aria-labelledby={labelId}
          className={cn("w-56", className)}
        >
          <span className="flex min-w-0 flex-1 gap-1">
            {labelPosition === "inline" && (
              <span id={labelId} className="text-muted-foreground">
                {label}:
              </span>
            )}
            <span className="truncate">
              {selected === undefined
                ? emptyText(selection)
                : labelOf(selected)}
            </span>
          </span>
        </SelectTrigger>
        <SelectContent align="start" alignItemWithTrigger={false}>
          {/* The group supplies the inset around the list. */}
          <SelectGroup>
            <SelectItem value={RESET}>All</SelectItem>
            {orderedItems.map((item, index) => {
              const entry = scentByItem.get(item);
              return (
                <SelectItem
                  key={index}
                  value={item}
                  disabled={entry?.scent === 0}
                >
                  <span className="flex-1 truncate">{labelOf(item)}</span>
                  {showCounts && (
                    <SelectItemScentLabel className="tabular-nums">
                      {(entry?.scent ?? 0).toLocaleString()}
                    </SelectItemScentLabel>
                  )}
                  <SelectItemScent ratio={entry?.ratio ?? 0} />
                </SelectItem>
              );
            })}
          </SelectGroup>
        </SelectContent>
      </Select>
    </ScentedField>
  );
}

export { ScentedSelect };
export type { ScentedSelectProps };
