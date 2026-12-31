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

const checkboxClassName =
  "size-3.5 focus-visible:border-input focus-visible:ring-0 data-checked:focus-visible:border-primary data-indeterminate:focus-visible:border-primary [&_[data-slot=checkbox-indicator]>svg]:size-3";

const rowClassName =
  "relative flex min-h-7 w-full cursor-default items-center gap-2 rounded-md px-2 py-1 text-xs/relaxed select-none has-focus-visible:bg-accent has-focus-visible:text-accent-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring/30";

/**
 * Excel-style multiple selection: toggling options edits a local draft, and
 * only Apply commits it. See `notes/decisions/scented-combobox.md`.
 *
 * Pass every option in `items`, always. One that other filters have emptied
 * should score 0: it is then listed last and disabled, keeping its tick. Only
 * the "All" row and "Only" can change that tick.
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

  const isEmptied = (item: Value) => scentByItem.get(item)?.scent === 0;
  // A stable sort, so each group keeps the order it had.
  const listedItems = [...orderedItems].sort(
    (a, b) => Number(isEmptied(a)) - Number(isEmptied(b))
  );

  const query = searchable ? search.trim().toLowerCase() : "";
  const visibleItems = listedItems.filter((item) =>
    getItemLabel(item).toLowerCase().includes(query)
  );

  // Seeding on open is what discards an abandoned draft: no close path needs
  // to clean up after itself.
  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setDraft(new Set(selection.type === "all" ? items : applied));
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

  // Puts `values` in the order of `list`. Any that aren't in it are kept at the
  // end.
  function inOrderOf(list: readonly Value[], values: ReadonlySet<Value>) {
    const known = list.filter((item) => values.has(item));
    const knownSet = new Set(known);
    return [...known, ...[...values].filter((item) => !knownSet.has(item))];
  }

  const allTicked = items.length > 0 && items.every((item) => draft.has(item));

  // Enter activates a row, as it does a FileSelectionItem. A checkbox only
  // handles Space by itself.
  function clickOnEnter(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    event.currentTarget.click();
  }

  function apply() {
    commit(
      allTicked
        ? { type: "all" }
        : { type: "only", values: inOrderOf(items, draft) }
    );
    setOpen(false);
  }

  // In the order the rows are listed, so the trigger names the first ticked one.
  const summary = inOrderOf(listedItems, new Set(applied));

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
          {items.length > 0 && (
            <div className="border-b p-1">
              <label className={cn(rowClassName, "hover:bg-accent")}>
                <Checkbox
                  checked={allTicked}
                  indeterminate={!allTicked && draft.size > 0}
                  onCheckedChange={() =>
                    setDraft(new Set(allTicked ? [] : items))
                  }
                  onKeyDown={clickOnEnter}
                  className={checkboxClassName}
                />
                All
              </label>
            </div>
          )}
          {visibleItems.length > 0 ? (
            <ul className="max-h-64 min-h-0 overflow-y-auto overscroll-contain p-1">
              {visibleItems.map((item, index) => {
                const entry = scentByItem.get(item);
                const checked = draft.has(item);
                const emptied = isEmptied(item);
                return (
                  <li key={index} className="group/option relative">
                    <label
                      className={cn(
                        rowClassName,
                        emptied
                          ? "opacity-50"
                          : "group-hover/option:bg-accent group-hover/option:text-accent-foreground group-has-focus-visible/option:bg-accent"
                      )}
                    >
                      {/* Sized to the check gutter of Select and Combobox, so
                          labels and bars line up across the three. */}
                      <Checkbox
                        checked={checked}
                        disabled={emptied}
                        onCheckedChange={() => toggle(item)}
                        onKeyDown={clickOnEnter}
                        className={checkboxClassName}
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {getItemLabel(item)}
                      </span>
                      {showCounts && (
                        <ComboboxItemScentLabel
                          className={cn(
                            "min-w-8 text-right tabular-nums",
                            // "Only" takes the count's place.
                            !emptied &&
                              "group-hover/option:opacity-0 group-has-focus-visible/option:opacity-0"
                          )}
                        >
                          {(entry?.scent ?? 0).toLocaleString()}
                        </ComboboxItemScentLabel>
                      )}
                      <ComboboxItemScent ratio={entry?.ratio ?? 0} />
                    </label>
                    {/* A sibling of the label, so it doesn't toggle the row.
                        It sits over the count, away from where one aims to
                        tick, and nothing moves. */}
                    {!emptied && (
                      <Button
                        variant="link"
                        size="xs"
                        aria-label={`Only ${getItemLabel(item)}`}
                        className="pointer-events-none absolute top-1/2 right-1 h-5 -translate-y-1/2 bg-accent bg-clip-border px-1 opacity-0 group-hover/option:pointer-events-auto group-hover/option:opacity-100 group-has-focus-visible/option:pointer-events-auto group-has-focus-visible/option:opacity-100"
                        onClick={() => setDraft(new Set([item]))}
                      >
                        Only
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="py-2 text-center text-muted-foreground">
              {noResultsMessage}
            </p>
          )}
          <div className="flex justify-end border-t p-1">
            <Button onClick={apply}>Apply</Button>
          </div>
        </PopoverContent>
      </Popover>
    </ScentedField>
  );
}

export { ScentedMultiSelect };
export type { ScentedMultiSelectProps };
