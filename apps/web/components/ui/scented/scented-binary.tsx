"use client";

import * as React from "react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type { ScentedFilterProps } from "@/components/ui/scented/scented-field";
import { selectedValues } from "@/components/ui/scented/selection";
import { useSelection } from "@/components/ui/scented/use-selection";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

interface ScentedBinaryProps<Value> extends Omit<
  ScentedFilterProps<Value>,
  "items" | "labelPosition" | "orderByScent" | "scale"
> {
  /** The two options, in the order to show them. */
  items: readonly [Value, Value];
  /**
   * `horizontal` puts the options side by side over one shared bar.
   * `vertical` stacks them, each over its own bar.
   * @default "horizontal"
   */
  orientation?: "horizontal" | "vertical";
  /**
   * What a vertical bar's length shows.
   * `proportion` makes it the option's share of the two, and `fill` gives the larger option the full width.
   * The horizontal bar is always split in proportion.
   * @default "proportion"
   */
  barLength?: "proportion" | "fill";
  /** Where the label sits. @default "above" */
  labelPosition?: "above" | "left";
}

/** The part of a bar that stands for one option, dark while it is selected. */
function barClassName(checked: boolean) {
  return cn(
    "block h-1 min-w-0.5 rounded-full",
    checked ? "bg-primary" : "bg-muted-foreground/25"
  );
}

/**
 * A filter for one of two options, such as yes or no.
 * Neither is checked until one is picked, and "Clear" goes back to that.
 *
 * Bars show each option's share of the two, unless vertical ones are set to fill.
 *
 * Keyboard: as a radio group.
 * The arrow keys move and select.
 * Tab reaches "Clear" after the options, wherever it is drawn.
 */
function ScentedBinary<Value>({
  label,
  labelPosition = "above",
  orientation = "horizontal",
  barLength = "proportion",
  items,
  getItemScent,
  getItemLabel = (item) => String(item),
  showCounts = true,
  value,
  defaultValue,
  onValueChange,
  disabled,
  className,
}: ScentedBinaryProps<Value>) {
  const labelId = React.useId();
  const groupRef = React.useRef<HTMLDivElement>(null);

  const [selection, commit] = useSelection({
    value,
    defaultValue,
    onValueChange,
  });
  const selected = selectedValues(selection).at(0);
  const vertical = orientation === "vertical";

  const options = items.map((item, index) => ({
    key: String(index),
    item,
    label: getItemLabel(item, index, items),
    scent: getItemScent(item, index, items),
    checked: item === selected,
  }));
  // What a full-width vertical bar stands for.
  const fullBar =
    barLength === "fill"
      ? Math.max(...options.map((option) => option.scent))
      : options.reduce((sum, option) => sum + option.scent, 0);

  function clear() {
    commit({ type: "all" });
    // "Clear" is about to be hidden, so focus goes back to the options.
    groupRef.current
      ?.querySelector<HTMLElement>("[role=radio]:not([data-disabled])")
      ?.focus();
  }

  const clearButton = (
    <Button
      variant="link"
      size="xs"
      // Hidden without moving anything, so that nothing shifts on a pick.
      className={cn(
        "h-4 px-1",
        // Drawn beside the label, but last in the DOM so that it is last to
        // be tabbed to.
        labelPosition === "above" && "absolute top-0.5 right-0",
        selection.type === "all" && "invisible"
      )}
      aria-label={`Clear ${label}`}
      disabled={disabled}
      onClick={clear}
    >
      Clear
    </Button>
  );

  return (
    <div
      data-slot="scented-binary"
      className={cn(
        "relative flex w-fit text-xs/relaxed",
        labelPosition === "above" ? "flex-col gap-1.5" : "items-start gap-2"
      )}
    >
      {/* The padding keeps a long label clear of "Clear". */}
      <span
        id={labelId}
        className={cn("font-medium", labelPosition === "above" && "pr-12")}
      >
        {label}
      </span>
      <div className={cn("flex w-56 flex-col gap-0.5", className)}>
        <RadioGroup
          ref={groupRef}
          aria-labelledby={labelId}
          value={options.find((option) => option.checked)?.key ?? null}
          onValueChange={(next) =>
            commit({ type: "only", values: [items[Number(next)]] })
          }
          disabled={disabled}
          className={cn(vertical ? "gap-2" : "grid-cols-2 gap-2")}
        >
          {options.map((option) => (
            <div key={option.key} className="flex min-w-0 flex-col">
              <label
                className={cn(
                  "flex items-center gap-2",
                  option.scent === 0 && "opacity-50"
                )}
              >
                <RadioGroupItem
                  value={option.key}
                  disabled={option.scent === 0}
                />
                <span className="truncate">{option.label}</span>
                {/* Still read out when hidden, as the bars are not. */}
                <span
                  className={
                    showCounts
                      ? cn(
                          "text-muted-foreground tabular-nums",
                          vertical && "ml-auto"
                        )
                      : "sr-only"
                  }
                >
                  {option.scent.toLocaleString()}
                </span>
              </label>
              {vertical && (
                // Indented to start under the label, past the radio button.
                <span className="block h-1 pl-6" aria-hidden>
                  {option.scent > 0 && (
                    <span
                      data-slot="scented-binary-bar"
                      className={barClassName(option.checked)}
                      style={{ width: `${(option.scent / fullBar) * 100}%` }}
                    />
                  )}
                </span>
              )}
            </div>
          ))}
        </RadioGroup>
        {!vertical && (
          // One full width, split in proportion. The gap shows where one
          // option ends and the next begins.
          <div className="flex h-1 gap-0.5" aria-hidden>
            {options.map(
              (option) =>
                option.scent > 0 && (
                  <span
                    key={option.key}
                    data-slot="scented-binary-bar"
                    className={barClassName(option.checked)}
                    style={{ flexGrow: option.scent, flexBasis: 0 }}
                  />
                )
            )}
          </div>
        )}
      </div>
      {clearButton}
    </div>
  );
}

export { ScentedBinary };
export type { ScentedBinaryProps };
