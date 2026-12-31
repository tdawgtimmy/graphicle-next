"use client";

import * as React from "react";
import { ChevronsUpDownIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  ComboboxItemScent,
  ComboboxItemScentLabel,
} from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  emptyText,
  ScentedField,
  type ScentedFilterProps,
} from "@/components/ui/scented/scented-field";
import { selectedValues } from "@/components/ui/scented/selection";
import { useScentedItems } from "@/components/ui/scented/use-scented-items";
import { useSelection } from "@/components/ui/scented/use-selection";

interface ScentedMultiSelectProps<Value> extends ScentedFilterProps<Value> {
  /** Called only when Apply commits a selection that filters differently. */
  onValueChange?: ScentedFilterProps<Value>["onValueChange"];
  /** Whether to show a search box above the options. @default true */
  searchable?: boolean;
  /** @default `Search ${label}` */
  searchPlaceholder?: string;
  /** Shown when the typed search matches nothing. */
  noResultsMessage?: React.ReactNode;
}

/**
 * Excel-style multiple selection: toggling options edits a local draft, and
 * only Apply commits it. See `notes/decisions/scented-combobox.md`.
 */
function ScentedMultiSelect<Value>({
  label,
  labelPosition = "inline",
  items,
  getItemScent,
  getItemLabel = (item) => String(item),
  scale,
  orderByScent = true,
  showCounts = true,
  emptyMeansAll = true,
  value,
  defaultValue,
  onValueChange,
  searchable = true,
  searchPlaceholder = `Search ${label}`,
  noResultsMessage = "No results found.",
  disabled,
  className,
}: ScentedMultiSelectProps<Value>) {
  const id = React.useId();
  const labelId = `${id}-label`;
  const valueId = `${id}-value`;

  const [selection, commit] = useSelection({
    value,
    defaultValue,
    emptyMeansAll,
    onValueChange,
  });
  const applied = selectedValues(selection);

  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [draft, setDraft] = React.useState<ReadonlySet<Value>>(new Set());

  const { orderedItems, scentByItem } = useScentedItems(
    items,
    getItemScent,
    scale,
    orderByScent
  );

  const query = searchable ? search.trim().toLowerCase() : "";
  const visibleItems = orderedItems.filter((item) =>
    getItemLabel(item).toLowerCase().includes(query)
  );

  // Seeding on open is what discards an abandoned draft: no close path needs
  // to clean up after itself.
  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setDraft(new Set(applied));
      setSearch("");
    }
    setOpen(nextOpen);
  }

  function toggle(item: Value) {
    setDraft((previous) => {
      const next = new Set(previous);
      if (!next.delete(item)) next.add(item);
      return next;
    });
  }

  // Reported in the order of `items`, not tick or scent order, so the summary
  // doesn't change its first name when counts do. Values no longer in `items`
  // (cross-filtered away) are kept at the end.
  function inItemOrder(values: ReadonlySet<Value>) {
    const known = items.filter((item) => values.has(item));
    const knownSet = new Set(known);
    return [...known, ...[...values].filter((item) => !knownSet.has(item))];
  }

  function apply() {
    commit(inItemOrder(draft));
    setOpen(false);
  }

  const summary = inItemOrder(new Set(applied));

  return (
    <ScentedField
      label={label}
      labelPosition={labelPosition}
      labelId={labelId}
      controlId={id}
    >
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger
          id={id}
          aria-labelledby={`${labelId} ${valueId}`}
          disabled={disabled}
          render={
            <Button
              variant="outline"
              className={cn("w-56 justify-between", className)}
            />
          }
        >
          <span className="flex min-w-0 flex-1 gap-1">
            {labelPosition === "inline" && (
              <span id={labelId} className="text-muted-foreground">
                {label}:
              </span>
            )}
            <span id={valueId} className="flex min-w-0">
              <span className="truncate">
                {summary.length > 0
                  ? getItemLabel(summary[0])
                  : emptyText(selection)}
              </span>
              {summary.length > 1 && (
                <span className="shrink-0">, +{summary.length - 1}</span>
              )}
            </span>
          </span>
          <ChevronsUpDownIcon className="text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="max-h-(--available-height) w-64 gap-0 p-0"
        >
          {searchable && (
            <div className="border-b p-1">
              <Input
                type="search"
                aria-label={searchPlaceholder}
                placeholder={searchPlaceholder}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          )}
          {visibleItems.length > 0 ? (
            <ul className="max-h-64 min-h-0 overflow-y-auto overscroll-contain p-1">
              {visibleItems.map((item, index) => {
                const entry = scentByItem.get(item);
                const checked = draft.has(item);
                return (
                  <li key={index}>
                    <label className="relative flex min-h-7 w-full cursor-default items-center gap-2 rounded-md px-2 py-1 text-xs/relaxed select-none hover:bg-accent hover:text-accent-foreground has-focus-visible:bg-accent has-focus-visible:text-accent-foreground">
                      {/* Sized to the check gutter of Select and Combobox, so
                          labels and bars line up across the three. */}
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => toggle(item)}
                        className="size-3.5 [&_[data-slot=checkbox-indicator]>svg]:size-3"
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {getItemLabel(item)}
                      </span>
                      {showCounts && (
                        <ComboboxItemScentLabel className="tabular-nums">
                          {(entry?.scent ?? 0).toLocaleString()}
                        </ComboboxItemScentLabel>
                      )}
                      <ComboboxItemScent ratio={entry?.ratio ?? 0} />
                    </label>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="py-2 text-center text-muted-foreground">
              {noResultsMessage}
            </p>
          )}
          <div className="flex justify-between border-t p-1">
            <Button variant="ghost" onClick={() => setDraft(new Set())}>
              Clear
            </Button>
            <Button onClick={apply}>Apply</Button>
          </div>
        </PopoverContent>
      </Popover>
    </ScentedField>
  );
}

export { ScentedMultiSelect };
export type { ScentedMultiSelectProps };
