# Learnings

A running bank of material for the portfolio write-up about building the new
version of Graphicle: decisions and their justifications, principles to follow,
and insights about improving the experience. Newest entries go at the bottom.

## 2026-12-31: Separate hovering from applying

**Context:** multiple selection in a scented widget that drives the canvas.

**Learning:** applying on every selection causes transitions to fire too
rapidly. Separating hover and apply makes linked interactions with the canvas
and other controls more interpretable and consistent.

**What it led to:** after some experimentation, a scented multiselect that
behaves like Excel worked best for rich interaction: edit a draft, then commit
it once with Apply. Single and multiple selection became separate components.

**Details:** [scented combobox decision](../decisions/scented-combobox.md)

## 2026-12-31: Design the selection widgets as filters

**Context:** aligning the scented select, combobox and multiselect.

**Learning:** because these are used as filters, an empty selection should mean
"All" by default, while still allowing empty to mean empty.

**What it led to:** an inline category label as the default style (with the
option to turn it off), and counts shown by default.

## 2026-12-31: Scent bars should be linear

**Context:** bars in the dropdown widgets were on a square-root scale.

**Learning:** a square-root scale is wrong for counts. It should be linear by
default, while keeping the ability to pass a custom scale.

## 2026-12-31: A component's value should not need interpreting

**Context:** how filters report an empty selection, which can mean "All" or
"None".

**Learning:** changing only the wording, while the value stays `null` or `[]`,
is concerning because it requires the caller to understand the difference.

**What it led to:** reconsidering the value's shape. A self-describing
selection type has been proposed, not yet agreed.

## 2026-12-31: A self-describing selection type

**Context:** follow-up to the empty-selection concern above.

**Learning:** agreed that a value which says what it means,
`{ type: "all" }` or `{ type: "only", values }`, is an elegant approach.

**What it led to:** all three scented filters report the same type. Their labels
can be inline (default), above or to the left, because both of the latter are
used frequently. Multiple selection is only available through the multiselect,
for now.

## 2026-12-31: Multiple selection should look like it

**Context:** selection marks across the scented filters.

**Learning:** the multiselect should show checkboxes, not a blank area that only
gains a check once selected.

**What it led to:** checkboxes in the multiselect, sized to the same gutter as
the check in the single-selection widgets so that labels and bars line up.

## 2026-12-31: Name components for their closed control

**Context:** the multiselect has a search box but is not called a combobox.

**Learning:** agreed to record a naming rule: a "combobox" is typed into
directly, while search inside a popover is an optional feature of a select.

**What it led to:** an optional `searchable` prop on the multiselect instead of
a separate MultiCombobox component.

## 2026-12-31: An "Only" shortcut in multiple selection

**Context:** narrowing a multiselect that already has many options ticked.

**Learning:** an "Only" button on hover, after the style of Kayak.com, helps
someone switch from many selections to a single one. It should sit inline
without disturbing the layout of the option.

**What it led to:** an overlaid "Only" button on each multiselect row.

## 2026-12-31: Stories are for people, unit tests are not stories

**Context:** planning agent tooling, after Storybook stories such as "when Apply
is clicked, should commit the draft once" appeared on the multiselect.

**Learning:** that is a unit test, not something for human documentation. If it
is valuable for human documentation, it needs to be written out what it is
doing, not just be in a component block with no text.

**What it led to:** a plan for a definition of done, story and writing
guidance (American English, with the Oxford comma), split across several
instruction files.

## 2026-12-31: Open question: checkboxes should show what "All" includes

**Context:** the multiselect shows every box unticked while reading "All".

**Learning:** if empty means "All", the checkboxes should all start ticked.
This may change the semantics overall.

**What it led to:** not yet decided.

## 2026-12-31: "All" is a default, not a meaning of empty

**Context:** follow-up to the question about ticking every box under "All".

**Learning:** rather than "empty = All", it is more "default = all selected".

**What it led to:** a proposal to remove `emptyMeansAll`; not yet implemented.

## 2026-12-31: Prefer consistent behaviour over guessed intent

**Context:** whether unticking from "All" should be recorded as an exclusion.

**Learning:** the semantics might mean "except", but there is enough ambiguity
that we just need consistent behavior. Options removed by another filter are
better kept visible: disabled in their current state, at the bottom, with a
scent of 0. The component may still change them ("All", "Only"); the user can't
toggle them directly.

**What it led to:** no `except` case. An "All" row in the multiselect, mirroring
the single-selection widgets.

## 2026-12-31: The summary should match what opening the list shows

**Context:** which name leads the multiselect's "First, +N" text.

**Learning:** it should follow the option order, whether by input or by scent.
Users opening the multiselect should see the first selected item.

**What it led to:** the trigger names the first ticked row as listed.

## 2026-12-31: Keep secondary actions away from the primary target

**Context:** "Only" sat right after the option label.

**Learning:** having "Only" replace the count avoids mistakes due to proximity;
hovering near the text to select an option risked clicking "Only" by accident.
Keyboard behaviour should be consistent with the file selection item: focus goes
to the option, then to its action.

**What it led to:** "Only" overlays the count, and focus and Enter follow the
file selection item.

## 2026-12-31: Unify keyboard behaviour across sibling controls

**Context:** keyboard navigation in the multiselect.

**Learning:** its behaviour needs to be unified with how Select and Combobox
work. Arrow keys move between options, right arrow reaches "Only", and "All" is
just another option in the list.

**What it led to:** the list became a single tab stop navigated by arrows.

## 2026-12-31: Keep library defaults where they carry meaning

**Context:** unifying how the three filters open from the keyboard.

**Learning:** it makes sense for Enter not to open the Combobox, because Enter
is associated with "entering" a search. Keep the default shadcn/ui behaviour.

**What it led to:** the Combobox is unchanged, and the multiselect's apply
shortcut got a visible hint.

## 2026-12-31: Focus should look like the pattern it belongs to

**Context:** a focus ring following the keyboard through the multiselect didn't
feel right.

**Learning:** it looked wrong for the ring to move along with the keyboard,
while Apply still needs one. Agreed: rings on controls, a highlight on list
options, and "Only" looks the same from the keyboard as on mouse hover.

**What it led to:** the focus table in the decision record, and one tab stop for
the Combobox.

## 2026-12-31: Committing should take a deliberate key

**Context:** whether Down on the last option should move focus to Apply.

**Learning:** agreed that it should not. Arrow keys are for choosing; reaching
the control that commits should be deliberate, so that overshooting a list can't
lead to an accidental apply. It also keeps the behaviour consistent with Select.

**What it led to:** arrows stay within the options. Tab and Cmd or Ctrl + Enter
remain the ways to apply.

## 2026-12-31: Disclose AI assistance where it is informative

**Context:** setting the repository's AI attribution and Git conventions.

**Learning:** disclose substantive AI contributions in PR descriptions and keep a
project-level disclosure in the README, rather than co-author trailers on
commits. Humans are responsible for architecture, design decisions, code review
and validation. Routine, incidental assistance needs no disclosure.

**What it led to:** the commit and PR rules in AGENTS.md, the README section, and
commit attribution turned off in the project's Claude Code settings.

## 2026-12-31: An example should help the person implementing

**Context:** a "Reading the selection" demo on the multiselect docs page, which
printed the reported value above the filter.

**Learning:** the example doesn't tell anything to someone implementing the
MultiSelect.

**What it led to:** replacing the demo with a code example of holding the
selection and filtering with it, and a rule in the story guidance.

## 2027-01-01: Watch for repeated passes over the same items

**Context:** reviewing `useScentedItems`, which walks the item list several times
to score, scale, and order it.

**Learning:** processing the items over and over again is one of the most common
ways to introduce inefficiency. Check whether each pass is necessary.

**What it led to:** a review of the hook's passes, which found the larger cost in
the caller. The multiselect docs example now counts its data once, and the page
calls this out as a gotcha.

## 2027-01-01: Item callbacks follow the array iteration signature

**Context:** typing `getItemScent` and `getItemLabel` on the scented filters.

**Learning:** they should carry the same signature as the array iteration
functions: passing in item, index, and array.

**What it led to:** a shared `ItemCallback` type used by `ScentedSelect`,
`ScentedCombobox`, and `ScentedMultiSelect`, where `index` and `array` refer to
the `items` prop.

## 2027-01-01: Fix a repeated contrast failure at its source

**Context:** the multiselect trigger failed contrast; after it was changed to
match Select's, the same pair was still failing across the light theme.

**Learning:** following the Select's pattern was correct, but the same violation
all over the place should be addressed.

**What it led to:** a slightly darker light-theme `--muted-foreground`.

## 2027-01-01: Keep an accessibility audit out of a feature branch

**Context:** accessibility fixes found during the scented multiselect work were
spreading to other components.

**Learning:** we are starting to mix a full accessibility audit with the scented
multiselect work.

**What it led to:** fixing the scented filters, opening a PR, and coming back to
accessibility elsewhere afterward.

## 2027-01-01: A clickable control should visibly respond to hover

**Context:** the Select and multiselect triggers had no noticeable hover in the
light theme.

**Learning:** the Combobox is okay without more, because the cursor changes over
the typing area and there is a slight hover over the chevron. The Select and
multiselect triggers need a noticeable hover.

**What it led to:** a light theme hover background on the Select-style triggers.

## 2027-01-01: The record should show who made the decisions

**Context:** rewording the AI assistance section of the scented multiselect pull
request.

**Learning:** there needs to be a record of me as the decision maker. I
originated most, if not all, of the changes, whether to interactions, designs,
accessibility, or anything else, and that needs to be reflected. AI is the
brush; I am the artist.

**What it led to:** agent instructions to review recent sessions for what the
human did and what the AI did before writing a pull request's disclosure.
Later, on the next pull request: the human contribution does not need to be
every little thing, which led to a two or three sentence limit.

## 2027-01-01: Keep Tab in the file list and add Up and Down

**Context:** deciding how to reach a file's Delete and Cancel buttons in
`FileDetailPanel`, after comparing the ARIA grid pattern, React Aria GridList,
and Adrian Roselli's case against ARIA grids. The first leaning was arrows only
within the list, in line with the Combobox, Select, and MultiSelect components.

**Learning:** having only Tab, as currently implemented, is nice because it is
clear when focus moves to just the Cancel button within a loading item. There is
just a handful of files, so keep Tab and add Up and Down.

**What it led to:** an unchanged Tab order, with Up and Down also moving from
file to file, and no grid roles.

## 2027-01-01: Document what a variant adds

**Context:** rewriting the stories for `ScentedSelect` and `ScentedCombobox`.

**Learning:** select and combobox are well-known UI components, so the
documentation only needs to focus on what the scented versions add.

**What it led to:** docs pages about counts, bars, ordering, the "All" row, the
value, and label placement, with behavior checks moved to test stories.
Later, on reading the result: an opening description should not read like a list
of unrelated implementation details. Keeping the pages simple means referring to
the implementation guidance on the `ScentedMultiSelect` page, such as "Filtering
your data". This led to openings that say what each filter is for, with a link.

## 2027-01-01: An empty option can stay selected but not be picked

**Context:** `ScentedSelect` and `ScentedCombobox` allowed picking an option
with a count of 0.

**Learning:** that is a behavioral bug. An option that was selected and is now 0
can remain selected, but the user shouldn't be able to select something that
is 0. It should be disabled, like a 0 option in the multiselect.

**What it led to:** all three scented filters list a 0 option last and disabled.

Later, on keyboard focus: if the ARIA guidance is that a disabled option should
stay focusable, then the multiselect should be changed. This led to its arrow
keys reaching disabled options, as in Select and Combobox.

## 2027-01-01: Offer a variant only if it has an advantage

**Context:** label placement for a yes, no, or "All" filter shown as a row of buttons.

**Learning:** there is no advantage visually or functionally to an inline label that I can think of.
Just left and above works.

**What it led to:** a mock-up with `left` and `above` only, although the other scented filters also offer `inline`.
`inline` was later tried against the button styling.
The row of buttons was then replaced by `ScentedBinary`, which offers `left` and `above`.

## 2027-01-02: Open question: when selection may color the scent

**Context:** whether a darker scent bar could show which option of a button row is chosen, against the earlier rule that scent color always reflects data, never selection state.

**Learning:** the rule is already not held for `ScentedSlider`, where coloring the selection is a critical part of the visual encoding.
It may only apply to the multiselect, because the checkbox is such a strong visual cue.

**What it led to:** not yet decided.
`ScentedBinary` darkens the selected part of its bar, to be evaluated.

## 2027-01-02: Go back to what a choice needs

**Context:** a row of buttons with All, Yes, and No had grown crowded with counts.

**Learning:** "I wonder if we are off target."
The original Graphicle only had something like this for binary choices, and three or more could easily warrant a select.

**What it led to:** `ScentedBinary`: radio buttons over one bar split in proportion, with "Clear" instead of an "All" option.

## 2027-01-02: Proportion or fill depends on the component

**Context:** whether the larger bar in a vertical `ScentedBinary` should fill the width, which raised the same question for the select-style filters.

**Learning:** keep vertical proportional as the default and add fill as an option.
For this component it makes sense; leave the selects as they are.

**What it led to:** a `barLength` prop on `ScentedBinary` only.
