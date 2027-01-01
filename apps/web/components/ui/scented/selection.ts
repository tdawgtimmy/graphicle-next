/**
 * What a scented filter reports. The value says what it means on its own:
 * "everything" and "nothing" can't be confused with each other.
 */
export type Selection<Value> =
  { type: "all" } | { type: "only"; values: readonly Value[] };

/** Whether `value` passes the filter described by `selection`. */
export function matchesSelection<Value>(
  selection: Selection<Value>,
  value: Value
): boolean {
  return selection.type === "all" || selection.values.includes(value);
}

/** The explicitly chosen values: none for "all". */
export function selectedValues<Value>(
  selection: Selection<Value>
): readonly Value[] {
  return selection.type === "all" ? [] : selection.values;
}

/** Whether two selections filter identically, ignoring order. */
export function isSameSelection<Value>(
  a: Selection<Value>,
  b: Selection<Value>
): boolean {
  if (a.type === "all" || b.type === "all") return a.type === b.type;
  const values = new Set(b.values);
  return (
    a.values.length === b.values.length &&
    a.values.every((value) => values.has(value))
  );
}
