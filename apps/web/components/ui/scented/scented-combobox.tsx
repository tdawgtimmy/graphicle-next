"use client";

import * as React from "react";
import { Combobox as ComboboxPrimitive } from "@base-ui/react";

import { cn } from "@/lib/utils";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemScent,
  ComboboxItemScentLabel,
  ComboboxList,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { InputGroupAddon } from "@/components/ui/input-group";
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
interface ScentedComboboxProps<Value>
  extends
    ScentedFilterProps<Value>,
    Omit<
      ComboboxPrimitive.Root.Props<unknown>,
      | keyof ScentedFilterProps<Value>
      | "children"
      | "multiple"
      | "filter"
      | "filteredItems"
      | "itemToStringLabel"
      | "itemToStringValue"
      | "isItemEqualToValue"
      | "onItemHighlighted"
    > {
  /** Shown when the typed search matches nothing. */
  noResultsMessage?: React.ReactNode;
}

function ScentedCombobox<Value>({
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
  noResultsMessage = "No results found.",
  disabled,
  className,
  ...props
}: ScentedComboboxProps<Value>) {
  const id = React.useId();
  const labelId = `${id}-label`;
  const anchorRef = useComboboxAnchor();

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
  const options = React.useMemo<(Value | Reset)[]>(
    () => [RESET, ...orderedItems],
    [orderedItems]
  );

  return (
    <ScentedField
      label={label}
      labelPosition={labelPosition}
      labelId={labelId}
      controlId={id}
    >
      <Combobox<Value | Reset>
        {...props}
        items={options}
        disabled={disabled}
        value={selection.type === "all" ? RESET : (selected ?? null)}
        // An empty label keeps the input blank, so the placeholder shows, and
        // drops the reset row from search results.
        itemToStringLabel={(item) => (item === RESET ? "" : labelOf(item))}
        onValueChange={(next) =>
          commit(
            next === RESET || next === null
              ? { type: "all" }
              : { type: "only", values: [next as Value] }
          )
        }
      >
        <div ref={anchorRef}>
          <ComboboxInput
            id={id}
            disabled={disabled}
            placeholder={emptyText(selection)}
            triggerLabel={`Show ${label} options`}
            className={cn(
              "w-56 [&_input]:placeholder:text-foreground",
              className
            )}
          >
            {labelPosition === "inline" && (
              <InputGroupAddon>
                <label id={labelId} htmlFor={id}>
                  {label}:
                </label>
              </InputGroupAddon>
            )}
          </ComboboxInput>
        </div>
        <ComboboxContent anchor={anchorRef}>
          <ComboboxEmpty>{noResultsMessage}</ComboboxEmpty>
          <ComboboxList>
            {(item: Value | Reset, index: number) => {
              if (item === RESET) {
                return (
                  <ComboboxItem key="reset" value={item}>
                    All
                  </ComboboxItem>
                );
              }
              const entry = scentByItem.get(item);
              return (
                <ComboboxItem
                  key={index}
                  value={item}
                  disabled={entry?.scent === 0}
                >
                  <span className="flex-1 truncate">{labelOf(item)}</span>
                  {showCounts && (
                    <ComboboxItemScentLabel className="tabular-nums">
                      {(entry?.scent ?? 0).toLocaleString()}
                    </ComboboxItemScentLabel>
                  )}
                  <ComboboxItemScent ratio={entry?.ratio ?? 0} />
                </ComboboxItem>
              );
            }}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </ScentedField>
  );
}

export { ScentedCombobox };
export type { ScentedComboboxProps };
