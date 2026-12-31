"use client";

import * as React from "react";
import { CheckIcon, ChevronsUpDownIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  useScentedItems,
  type ScentScaleFactory,
} from "@/components/ui/scented/use-scented-items";

interface ScentedMultiSelectProps<Value> {
  items: readonly Value[];
  getItemScent: (item: Value) => number;
  /** Text for each option. The search box matches against it. */
  getItemLabel?: (item: Value) => string;
  scale?: ScentScaleFactory;
  /** Whether to order items by scent, highest first. @default true */
  orderByScent?: boolean;
  /** The applied selection, when controlled. */
  value?: readonly Value[];
  /** The initially applied selection, when uncontrolled. */
  defaultValue?: readonly Value[];
  /** Called only when Apply commits a selection that differs from the last one. */
  onValueChange?: (value: Value[]) => void;
  /** Text on the trigger button. */
  label?: React.ReactNode;
  searchPlaceholder?: string;
  emptyMessage?: React.ReactNode;
  disabled?: boolean;
  className?: string;
}

/**
 * Excel-style multiple selection: toggling options edits a local draft, and
 * only Apply commits it. See `notes/decisions/scented-combobox.md`.
 */
function ScentedMultiSelect<Value>({
  items,
  getItemScent,
  getItemLabel = (item) => String(item),
  scale,
  orderByScent = true,
  value,
  defaultValue = [],
  onValueChange,
  label = "Select",
  searchPlaceholder = "Search",
  emptyMessage = "No results found.",
  disabled,
  className,
}: ScentedMultiSelectProps<Value>) {
  const [uncontrolledValue, setUncontrolledValue] =
    React.useState(defaultValue);
  const applied = value ?? uncontrolledValue;

  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [draft, setDraft] = React.useState<ReadonlySet<Value>>(new Set());

  const { orderedItems, scentByItem } = useScentedItems(
    items,
    getItemScent,
    scale,
    orderByScent
  );

  const query = search.trim().toLowerCase();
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

  function apply() {
    const unchanged =
      draft.size === applied.length && applied.every((item) => draft.has(item));
    if (!unchanged) {
      const next = Array.from(draft);
      setUncontrolledValue(next);
      onValueChange?.(next);
    }
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        disabled={disabled}
        render={
          <Button
            variant="outline"
            className={cn("justify-between", className)}
          />
        }
      >
        {label}
        <span className="flex items-center gap-1">
          {applied.length > 0 && (
            <Badge variant="secondary">{applied.length}</Badge>
          )}
          <ChevronsUpDownIcon className="text-muted-foreground" />
        </span>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="max-h-(--available-height) w-64 gap-0 p-0"
      >
        <div className="border-b p-1">
          <Input
            type="search"
            aria-label="Search options"
            placeholder={searchPlaceholder}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        {visibleItems.length > 0 ? (
          <ul className="max-h-64 min-h-0 overflow-y-auto overscroll-contain p-1">
            {visibleItems.map((item, index) => {
              const entry = scentByItem.get(item);
              const checked = draft.has(item);
              return (
                <li key={index}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    className="relative flex min-h-7 w-full cursor-default items-center gap-2 rounded-md px-2 py-1 text-left text-xs/relaxed outline-hidden select-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground"
                    onClick={() => toggle(item)}
                  >
                    <CheckIcon
                      aria-hidden
                      className={cn(
                        "size-3.5 shrink-0",
                        !checked && "opacity-0"
                      )}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {getItemLabel(item)}
                    </span>
                    <ComboboxItemScentLabel className="tabular-nums">
                      {(entry?.scent ?? 0).toLocaleString()}
                    </ComboboxItemScentLabel>
                    <ComboboxItemScent ratio={entry?.ratio ?? 0} />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-2 text-center text-muted-foreground">
            {emptyMessage}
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
  );
}

export { ScentedMultiSelect };
export type { ScentedMultiSelectProps };
