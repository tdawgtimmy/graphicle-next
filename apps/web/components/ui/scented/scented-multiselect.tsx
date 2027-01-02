"use client";

import * as React from "react";
import { ChevronDownIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  ComboboxItemScent,
  ComboboxItemScentLabel,
} from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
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
import { selectTriggerClassName } from "@/components/ui/select";
import { selectedValues } from "@/components/ui/scented/selection";
import {
  bindItemLabel,
  useScentedItems,
} from "@/components/ui/scented/use-scented-items";
import { useSelection } from "@/components/ui/scented/use-selection";

interface ScentedMultiSelectProps<Value> extends ScentedFilterProps<Value> {
  /** Called only when Apply commits a selection that filters differently. */
  onValueChange?: ScentedFilterProps<Value>["onValueChange"];
  /**
   * Whether to show a search box above the options.
   * @default true
   */
  searchable?: boolean;
  /** @default `Search ${label}` */
  searchPlaceholder?: string;
  /** Shown when the typed search matches nothing. */
  noResultsMessage?: React.ReactNode;
}

const checkboxClassName =
  "size-3.5 focus-visible:border-input focus-visible:ring-0 data-checked:focus-visible:border-primary data-indeterminate:focus-visible:border-primary [&_[data-slot=checkbox-indicator]>svg]:size-3";

const rowClassName =
  "relative flex min-h-7 w-full cursor-default items-center gap-2 rounded-md px-2 py-1 text-xs/relaxed select-none has-focus-visible:bg-accent has-focus-visible:text-accent-foreground";

/** Stands for the "All" row when tracking which row is the list's tab stop. */
const ALL = Symbol("all");

/**
 * Arrow-key movement through the rows, "All" included, as in a Select: no
 * wrapping, and Home and End jump to the ends. Disabled rows can be focused, so
 * that they can be discovered. Right reaches a row's "Only" button and Left
 * returns.
 *
 * `onLeaveTop` is called for Up on the first row, and `onType` for a typed
 * character, given the rows from the next one round to the current one.
 */
function moveBetweenRows(
  event: React.KeyboardEvent<HTMLElement>,
  onLeaveTop: () => void,
  onType: (character: string, following: HTMLElement[]) => void
) {
  const { key, metaKey, ctrlKey, altKey } = event;
  if (metaKey || ctrlKey || altKey) return;

  const rows = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>("[role=checkbox]")
  );
  const row = (event.target as HTMLElement).closest("[data-row]");
  const current = row?.querySelector<HTMLElement>("[role=checkbox]");
  const index = current ? rows.indexOf(current) : -1;
  if (!row || index === -1) return;

  if (key.length === 1 && key !== " ") {
    onType(key, [...rows.slice(index + 1), ...rows.slice(0, index + 1)]);
    return;
  }

  const moves: Record<string, () => void> = {
    ArrowDown: () => rows[Math.min(index + 1, rows.length - 1)].focus(),
    ArrowUp: () => (index === 0 ? onLeaveTop() : rows[index - 1].focus()),
    Home: () => rows[0].focus(),
    End: () => rows[rows.length - 1].focus(),
    ArrowRight: () => row.querySelector<HTMLElement>("[data-only]")?.focus(),
    ArrowLeft: () => current?.focus(),
  };
  if (!(key in moves)) return;
  event.preventDefault();
  moves[key]();
}

/** The modifier to name in the apply hint. Only read once the popover is open. */
function modifierKey() {
  return /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl";
}

/**
 * Excel-style multiple selection: toggling options edits a local draft, and only Apply commits it.
 * See `notes/decisions/scented-combobox.md`.
 *
 * Pass every option in `items`, always.
 * One that other filters have emptied should score 0: it is then listed last and disabled, keeping its tick.
 * Only the "All" row and "Only" can change that tick.
 *
 * Keyboard: Enter, Space, Up, or Down opens it.
 * The list is one tab stop, moved through with the arrow keys.
 * Space or Enter toggles, and Cmd or Ctrl + Enter applies.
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
  const [activeRow, setActiveRow] = React.useState<Value | typeof ALL>(ALL);
  const searchRef = React.useRef<HTMLInputElement>(null);

  const { orderedItems, scentByItem } = useScentedItems(
    items,
    getItemScent,
    scale,
    orderByScent
  );
  const labelOf = bindItemLabel(getItemLabel, items, scentByItem);

  const isEmptied = (item: Value) => scentByItem.get(item)?.scent === 0;
  const query = searchable ? search.trim().toLowerCase() : "";
  const visibleItems = orderedItems.filter((item) =>
    labelOf(item).toLowerCase().includes(query)
  );

  // Seeding on open is what discards an abandoned draft: no close path needs
  // to clean up after itself.
  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setDraft(new Set(selection.type === "all" ? items : applied));
      setSearch("");
      setActiveRow(ALL);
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

  // Falls back to "All" when a search hides the last focused row.
  const tabStop = visibleItems.some((item) => item === activeRow)
    ? activeRow
    : ALL;

  function typeInList(character: string, following: HTMLElement[]) {
    // Moving focus during keydown sends the character to the search box.
    if (searchable) {
      searchRef.current?.focus();
      return;
    }
    // Jumping by letter passes over disabled rows, as a Select does.
    following
      .find(
        (row) =>
          row.getAttribute("aria-disabled") !== "true" &&
          row
            .closest("[data-row]")
            ?.getAttribute("data-row")
            ?.toLowerCase()
            .startsWith(character.toLowerCase())
      )
      ?.focus();
  }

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
  const summary = inOrderOf(orderedItems, new Set(applied));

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
          // A button opens on Enter and Space by itself; a Select also opens on
          // the arrows.
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
            event.preventDefault();
            handleOpenChange(true);
          }}
          aria-labelledby={`${labelId} ${valueId}`}
          disabled={disabled}
          // Styled as the Select's trigger, which stays the same while open, so
          // the muted label keeps its contrast.
          data-size="default"
          className={cn(selectTriggerClassName, "w-56", className)}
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
                  ? labelOf(summary[0])
                  : emptyText(selection)}
              </span>
              {summary.length > 1 && (
                <span className="shrink-0">, +{summary.length - 1}</span>
              )}
            </span>
          </span>
          <ChevronDownIcon className="text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent
          aria-label={label}
          align="start"
          className="max-h-(--available-height) w-64 gap-0 p-0"
          onKeyDownCapture={(event) => {
            if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) {
              return;
            }
            event.preventDefault();
            event.stopPropagation();
            apply();
          }}
        >
          {searchable && (
            <div className="border-b p-1">
              <Input
                ref={searchRef}
                type="search"
                // No ring, as for the input inside a Combobox popup: the text
                // cursor shows where focus is. The browser's own clear button
                // is hidden, as it doesn't follow the theme.
                className="focus-visible:border-input focus-visible:ring-0 [&::-webkit-search-cancel-button]:appearance-none"
                onKeyDown={(event) => {
                  if (event.key !== "ArrowDown") return;
                  event.preventDefault();
                  event.currentTarget
                    .closest("[data-slot=popover-content]")
                    ?.querySelector<HTMLElement>("[role=checkbox]")
                    ?.focus();
                }}
                aria-label={searchPlaceholder}
                placeholder={searchPlaceholder}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          )}
          {/* "All" scrolls with the options, pinned to the top, so that the
            scrolling region always holds the list's tab stop. The padding keeps
            a focused row from stopping underneath it. */}
          <div
            className="max-h-73 min-h-0 scroll-pt-10 overflow-y-auto overscroll-contain"
            onKeyDown={(event) =>
              moveBetweenRows(
                event,
                () => searchRef.current?.focus(),
                typeInList
              )
            }
          >
            {items.length > 0 && (
              <div
                data-row="All"
                className="sticky top-0 z-10 border-b bg-popover p-1"
              >
                <label
                  className={cn(
                    rowClassName,
                    "hover:bg-accent hover:text-accent-foreground"
                  )}
                >
                  <Checkbox
                    checked={allTicked}
                    indeterminate={!allTicked && draft.size > 0}
                    onCheckedChange={() =>
                      setDraft(new Set(allTicked ? [] : items))
                    }
                    tabIndex={tabStop === ALL ? 0 : -1}
                    onFocus={() => setActiveRow(ALL)}
                    onKeyDown={clickOnEnter}
                    className={checkboxClassName}
                  />
                  All
                </label>
              </div>
            )}
            {visibleItems.length > 0 ? (
              <ul className="p-1">
                {visibleItems.map((item, index) => {
                  const entry = scentByItem.get(item);
                  const checked = draft.has(item);
                  const emptied = isEmptied(item);
                  return (
                    <li
                      key={index}
                      data-row={labelOf(item)}
                      className="group/option relative"
                    >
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
                          // Not `disabled`, which would take it out of reach
                          // of the keyboard.
                          readOnly={emptied}
                          aria-disabled={emptied || undefined}
                          onCheckedChange={() => toggle(item)}
                          tabIndex={tabStop === item ? 0 : -1}
                          onFocus={() => setActiveRow(() => item)}
                          onKeyDown={clickOnEnter}
                          className={checkboxClassName}
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {labelOf(item)}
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
                          data-only
                          tabIndex={-1}
                          aria-label={`Only ${labelOf(item)}`}
                          className="pointer-events-none absolute top-1/2 right-1 h-5 -translate-y-1/2 bg-accent bg-clip-border px-1 opacity-0 group-hover/option:pointer-events-auto group-hover/option:opacity-100 group-has-focus-visible/option:pointer-events-auto group-has-focus-visible/option:opacity-100 focus-visible:border-transparent focus-visible:underline focus-visible:ring-0"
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
          </div>
          <div className="flex items-center justify-between border-t p-1">
            <span className="flex items-center gap-1 px-1 text-muted-foreground">
              {open && (
                <KbdGroup>
                  <Kbd>{modifierKey()}</Kbd>
                  <Kbd>↵</Kbd>
                </KbdGroup>
              )}
              to apply
            </span>
            <Button
              aria-keyshortcuts="Meta+Enter Control+Enter"
              onClick={apply}
            >
              Apply
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </ScentedField>
  );
}

export { ScentedMultiSelect };
export type { ScentedMultiSelectProps };
