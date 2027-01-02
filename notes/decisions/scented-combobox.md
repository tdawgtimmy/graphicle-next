# Scented combobox: design decision

**Date:** 2026-08-03
**Component:** `components/ui/combobox.tsx`
**Reference:** Heer, J., et al. "Scented Widgets: Improving Navigation Cues with Embedded Visualizations."

## Goal

Enhance the combobox into a "scented widget": render a small bar beneath each
item, scaled to a "count" associated with that item, so the list itself
carries information scent about the underlying data distribution.

## Question

Where should the count → bar-scale computation live?

1. A `scentCounts` prop on `ComboboxList`, which inspects/collects data from
   its rendered `ComboboxItem`s.
2. A prop on `ComboboxItem` that `ComboboxList` reads to build the counts
   list and do the scaling itself.
3. Compute the scale outside the component tree (in the consumer), and pass
   an already-normalized value down to a small presentational piece.

## Decision: option 3

Scaling is computed once by the consumer (wherever the item data with counts
is assembled), producing a normalized `0–1` fraction per item. A new small,
presentational component (e.g. `ComboboxItemScent`) takes that fraction and
renders the bar — no new data plumbing through `ComboboxList` or `Root`.

## Why not option 1 (List inspects children)

`combobox.tsx` renders items via Base UI's `Collection` render-prop pattern:

```tsx
<ComboboxCollection>
  {(item) => <ComboboxItem value={item.value}>{item.label}</ComboboxItem>}
</ComboboxCollection>
```

`ComboboxItem` elements aren't a static children array `ComboboxList` can
walk before rendering — they're produced lazily, per row, by a function
(and Base UI reserves the right to virtualize that list). `List` has no
synchronous view of "all the items with their scent props" to introspect.
To get that data, `List` would have to duplicate the same traversal over the
underlying `items` array the consumer already has in scope — at which point
nothing was saved by inspecting children instead of just using the data
directly.

## Why not option 2 (prop on Item that List reads)

Same underlying problem as option 1: it still relies on `List` collecting
values from children it doesn't have static access to. It also pushes a
business-logic decision (how to normalize/scale a count distribution) into a
component whose job is layout and filtering, not data transformation.

## Why the scale should be global and fixed (not dynamic)

Considered whether the scent bars should re-normalize against the _currently
filtered_ subset as the user types (i.e. relative scent). Rejected:

- The Heer et al. motivation for scented widgets is preserving information
  scent while narrowing down a search — that argues for a **stable, global**
  scale computed once, not one that rescales on every keystroke and shifts
  the reference point out from under the user.
- `ComboboxList` only sees the live filtered set at render time, so it isn't
  the right place to own a "relative to what's currently visible"
  computation even if we wanted it — that data view lives one level up, in
  whatever owns the full item list.

The one case where counts legitimately _do_ change is external
cross-filtering (e.g. another active filter has reduced the population, such
as excluding non-pediatricians before the combobox ever sees the data). This
is not a special case to design around: it's handled naturally by props and
the normal render cycle — the consumer recomputes the global max/scale
whenever its upstream filtered dataset changes, and passes fresh fractions
down. No separate "relative scent" mode is needed inside the combobox itself.

## Planned shape

- A higher-order component wrapping `Combobox` + item rendering, using
  `useMemo` to compute per-item normalized fractions from the full
  (cross-filtered, if applicable) item set once per data change.
- `ComboboxItemScent`: a small, `aria-hidden` presentational component
  (sibling to item content, similar in spirit to `ComboboxItemIndicator`)
  that takes a `0–1` fraction and renders the bar. No context, no data
  plumbing through `ComboboxList`/`Root`.
- Scale function (linear vs. log/sqrt for skewed distributions) is a
  decision left to the consumer's `useMemo`, not baked into the primitive.

## Selection state should not change scent color

**Date:** 2026-08-04

Once `ComboboxItemScent` (the bar) and `ComboboxItemScentLabel` (the
optional `showScentLabel` count) existed, the initial implementation made
both switch from a muted color to `currentColor` when their item was
selected — matching the color of the item's checkmark, via a
`group-data-[selected]/item:` variant keyed off a `group/item` class added
to `ComboboxItem`.

### Question

Should selecting an item change how its scent bar/label are colored?

### Decision: no — scent color always reflects data, never selection state

Reverted both `group-data-[selected]/item:bg-current` (on the bar) and
`group-data-[selected]/item:text-current` (on the label). `ComboboxItem` no
longer carries the `group/item` class at all, since nothing needs it now.

### Why

The core value of a scented widget (Heer et al.) is letting someone compare
magnitude across the _whole_ list at a glance, before they've committed to a
choice. Color/opacity was already the channel encoding that magnitude
information (muted = low emphasis, full = high emphasis in the mental model
we'd built). Reusing that same channel to _also_ mean "this is the selected
item" overloads it with a second, unrelated meaning:

- It's redundant: the checkmark (`ComboboxPrimitive.ItemIndicator`) already
  communicates "selected" unambiguously. The scent decorations didn't need
  to repeat that signal.
- It's actively counterproductive to the comparative-scanning use case: a
  small-count item that happens to be selected would visually outweigh a
  much larger unselected item, since color contrast tends to win over bar
  length in peripheral scanning. That's the opposite of what a scented
  widget is for.
- It created an inconsistency once `showScentLabel` was added: fixing the
  bar's semantics but leaving the label reactive to selection would mean two
  pieces of the same feature following different rules for no visible
  reason.

The rule going forward: scent decorations (bar and label) always render the
data faithfully, full stop. Selection state lives exclusively in the
existing checkmark/background/native indicators. This follows the same
principle as the "global and fixed" scale decision above: keep the scent
channel about the data, and let interaction state be communicated through
the channels already dedicated to it.

Note this is distinct from the _highlight_ (hover/keyboard-focus) state,
which `ComboboxItem` already recolors descendant text via a pre-existing
`data-highlighted:**:text-accent-foreground` rule, for contrast against the
highlighted background — that's a legibility mechanism, not a data/selection
signal, and applies to any text in a highlighted row regardless of this
feature.

## Single and multiple selection are separate components

**Date:** 2026-12-31

`ScentedCombobox` previously took a `multiple` prop and rendered chips.

### Decision

Split it in two:

- `ScentedCombobox` (`components/ui/scented/scented-combobox.tsx`): single
  selection, applied immediately.
- `ScentedMultiSelect` (`components/ui/scented/scented-multiselect.tsx`): an
  Excel-style popover with search, checkable rows, and **Clear** / **Apply**.
  Ticking a row edits a local draft. The draft is seeded from the applied
  selection each time the popover opens, and is committed only by Apply.
  Closing any other way discards it.

### Why

- Applying on every selection causes transitions to fire too rapidly. Building
  up a selection of several values would restart the canvas transition with
  each click, before the previous one could be read.
- Separating hover and apply makes linked interactions with the canvas and
  other controls more interpretable and consistent. Exploring can give
  lightweight feedback, while a change to the shared state is a deliberate act
  that produces one transition.

This came out of experimentation: a scented multiselect that behaves like
Excel worked best for rich interaction.

### Consequences

- `onValueChange` fires only when Apply commits a selection that differs from
  the applied one, so an unchanged Apply triggers no transition.
- **Clear** empties the draft only. It takes effect on Apply, like any other
  edit.
- The search box filters what is visible, not what is selected: ticks hidden by
  a search are kept, and Clear removes them too.
- Scent scale stays global and fixed, and selection state still does not change
  scent color (see above).
- No hover preview is wired up yet. The component keeps the two actions
  separate so that one can be added without changing what Apply means.

## The scented widgets are filters

**Date:** 2026-12-31

Applies to `ScentedSelect`, `ScentedCombobox` and `ScentedMultiSelect`.

### The value says what it means

```ts
type Selection<Value> =
  | { type: "all" }
  | { type: "only"; values: readonly Value[] };
```

Choosing nothing usually means "All" in a filter, but sometimes has to mean
nothing. Changing only the wording, with the value staying `null` or `[]`, would
require the caller to know how each widget was configured. With `Selection`,
an empty list always means nothing matches, and `matchesSelection` is the one
filtering path. `emptyMeansAll` (default `true`) only decides what a widget
produces when nothing is chosen.

The cost: the single-selection widgets report a one-item list, not a bare value.
An object was chosen over an `"all"` string so it can't collide with an option.

### Presentation

- **Inline label and "All"** by default (`Profession: All`). "Select…" suggests
  something is required, and a placeholder disappears once a value is chosen.
  `labelPosition` can put the label `above` or to the `left` instead.
- **Counts shown by default** (`showCounts`), in a right-aligned column.
- **Selection marks on the left**, so they don't compete with the counts. The
  bar starts under the label, not under the mark.
- **Checkboxes in the multiselect, a check in the single-selection widgets.**
  An empty box shows that several options can be picked; a check that only
  appears once selected does not.
- **Multiple selections read "First, +N"**, where "first" is the first ticked
  row as listed: highest scent, or input order when `orderByScent` is off. What
  the trigger names is what you see first on opening. It can therefore change
  when counts do.
- **One way to multi-select:** `ScentedSelect` no longer takes `multiple`.

### Bars are linear

The dropdowns used a square-root scale from the smallest count to the largest,
which overstated small values and gave the smallest no bar. The default is now
zero-based linear for every scented widget. `scale` still accepts a custom one.

## Naming: a component is named for its closed control

**Date:** 2026-12-31

| Component | Closed control | Search |
|---|---|---|
| `ScentedSelect` | a button | none |
| `ScentedCombobox` | a text input | typing in the control is the search |
| `ScentedMultiSelect` | a button | an optional helper in the popover (`searchable`) |

A "combobox" is something you type into directly. A search box inside a popover
doesn't change how the control is used, so it is a prop rather than a separate
`MultiCombobox`, which would duplicate the draft and Apply logic. Some libraries
call a button that opens a searchable list a combobox; this rule is ours.

`searchable` defaults to `true`, keeping the Excel-like behaviour. It is set by
the caller and not by item count, so the box doesn't come and go as
cross-filtering changes the list.

## "Only" on multiselect rows

**Date:** 2026-12-31

Hovering or keyboard-focusing a row shows an **Only** button in place of its
count, in the style of Kayak's filters. It ticks that option and unticks every other,
including ones hidden by the search. It makes going from many selections to one
a single click.

Like any other tick it edits the draft, so it takes effect on **Apply**. The
button is overlaid, so the row doesn't move.

It first sat right after the label. That put it where one aims to tick an option,
inviting accidental clicks, so it moved to the count's place.

See "Keyboard navigation" below for how the button is reached.

## "All" is a default, not a meaning of empty

**Date:** 2026-12-31

Supersedes `emptyMeansAll` and the multiselect's **Clear** button.

- Every widget defaults to `{ type: "all" }`. Empty always means nothing:
  `{ type: "only", values: [] }`. `emptyMeansAll` is removed.
- The multiselect has an **All** row, matching the one in the single-selection
  widgets. It is ticked, partial or unticked to show what is included, and
  clicking it ticks or unticks every option, including those hidden by search.
  Everything ticked is reported as `"all"`.

### No "except" case

Unticking from All could mean "everyone except these", which would include
options that appear later. There is enough ambiguity that consistent behaviour
matters more: the value lists what is ticked.

Instead, options don't come and go. The caller passes every option, and one that
another filter has emptied scores 0. The multiselect lists it last, disabled, in
its current state. The user can't tick or untick it directly; **All** can tick
or untick it, and **Only** can untick it.

## Keyboard navigation

**Date:** 2026-12-31

The multiselect behaves like Select and Combobox:

| Keys | Action |
|---|---|
| Tab | focuses the trigger |
| Enter, Space, Up, Down | opens the popover |
| Up, Down, Home, End | move between options, "All" included; no wrapping |
| Right, Left | reach a row's "Only" button, and return |
| Space, Enter | toggle the option |
| Cmd or Ctrl + Enter | apply |
| Escape | close and discard |

The list is a single tab stop, so Tab goes search, list, Apply however long the
list is. Focus starts in the search box, as in the Combobox, or on "All" without
one, as in the Select. Typing on a row moves to the search box; without one it
jumps by first letter, passing over disabled options. Arrow keys reach disabled
options (see "An option scoring 0 cannot be picked").

"All" sits inside the scrolling area, pinned to its top. With it outside, the
area held nothing Tab could reach whenever "All" was the tab stop
(axe `scrollable-region-focusable`).

This replaces tabbing from each option to its button, which followed
`FileSelectionItem` but made every row two tab stops.

**Apply hint.** The footer shows the shortcut (⌘↵ on Apple devices, Ctrl ↵
elsewhere), since nothing else would reveal it.

**Enter does not open the Combobox.** We keep the shadcn default: in a text
input, Enter is associated with entering a search.

## Where focus shows

**Date:** 2026-12-31

| Where you are | What shows |
|---|---|
| Closed trigger | ring |
| Search box | text cursor only |
| Options and "All" | background highlight |
| "Only" | row highlight and underline |
| Apply | ring |

This follows the Select, where options are highlighted rather than ringed, and
the Combobox, whose popup input has no ring. "Only" looks the same from the
keyboard as under the mouse.

The Combobox's caret button is no longer a tab stop. This departs from the
shadcn default; the arrow keys already open the list from the input.

## Down on the last option does not reach Apply

**Date:** 2026-12-31

Arrow keys stay within the options; Down on the last one does nothing.

- **Consistency:** the Select stops at its last option.
- **Accidental commits:** holding Down through a long list would overshoot onto
  Apply, and the next Enter, the key used to tick options, would apply and close.
- **Already close:** Tab goes from any option to Apply, and Cmd or Ctrl + Enter
  applies without moving.

Up from "All" does reach the search box. That is not the same case: the search
box and the list work together to choose options, while Apply commits them.
Crossing into it should take a deliberate key.

## An option scoring 0 cannot be picked

**Date:** 2027-01-01

`ScentedSelect` and `ScentedCombobox` now treat a 0 option as the multiselect
does: listed last, even when `orderByScent` is off, and disabled. One that was
already selected stays selected. "All" or another option replaces it.

Before this, both let someone pick an option that would match nothing.

The arrow keys reach a disabled option in all three filters, and it cannot be
changed from there. Select and Combobox do this by Base UI's default, and the
multiselect was changed to match. The
[ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/)
advise that listbox options stay focusable when they need to be discoverable.

## Two options get their own control

**Date:** 2027-01-02

`ScentedBinary` filters on an attribute with two options, as the original Graphicle did.
Three or more options can use a select.

- **Horizontal by default:** radio buttons in equal columns over one bar, split in proportion.
  The gap marks the boundary, so the two parts need no different shades.
- **Vertical:** a radio group with a bar under each option.
  Bars are proportional by default, and `barLength="fill"` gives the larger one the full width.
  The select-style filters are unchanged.
- **Neither checked means no filter.**
  "Clear" goes back to that, in the style of the multiselect's "Only".
- **The selected part of the bar is dark** (being evaluated).
  This departs from "scent color always reflects data, never selection state".
