import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { ScentedMultiSelect } from "@/components/ui/scented/scented-multiselect";
import multiSelectMeta, {
  NarrowingToOneOption,
  OptionsEmptiedByOtherFilters,
} from "./scented-multiselect.stories";

const meta = {
  ...multiSelectMeta,
  title: "ui/scented/ScentedMultiSelect",
  tags: ["!dev", "!autodocs", "!manifest"],
} satisfies Meta<typeof ScentedMultiSelect<Produce>>;

export default meta;

type Story = StoryObj<Meta<typeof ScentedMultiSelect<Produce>>>;
type Produce = (typeof multiSelectMeta.args.items)[number];

const produce = multiSelectMeta.args.items;
const [apple, banana] = produce;

/** The list is portaled, so queries go through the document body. */
function setup(canvasElement: HTMLElement) {
  const body = within(canvasElement.ownerDocument.body);
  const trigger = () => body.getByRole("button", { name: /produce/i });
  const closed = () =>
    waitFor(() => expect(body.queryByRole("dialog")).not.toBeInTheDocument());
  return {
    body,
    trigger,
    closed,
    open: async () => {
      await userEvent.click(trigger());
      await body.findByRole("dialog");
    },
    apply: async () => {
      await userEvent.click(body.getByRole("button", { name: "Apply" }));
      await closed();
    },
    option: (name: RegExp) => body.getByRole("checkbox", { name }),
    all: () => body.getByRole("checkbox", { name: "All" }),
    search: () => body.getByRole("searchbox", { name: "Search Produce" }),
    // "Only" takes pointer events while its row is hovered, and a simulated
    // pointer does not trigger CSS :hover.
    only: (label: string) =>
      userEvent.click(body.getByRole("button", { name: `Only ${label}` }), {
        pointerEventsCheck: 0,
      }),
    focused: (element: () => HTMLElement) =>
      waitFor(() => expect(element()).toHaveFocus()),
  };
}

const onlyBanana: Story["args"] = {
  defaultValue: { type: "only", values: [banana] },
};

export const CommitsOnceOnApply: Story = {
  name: "Commits the draft once on Apply",
  play: async ({ args, canvasElement }) => {
    const { trigger, open, apply, option } = setup(canvasElement);
    await open();
    await userEvent.click(option(/banana/i));
    await userEvent.click(option(/^apple/i));
    await expect(args.onValueChange).not.toHaveBeenCalled();
    await expect(trigger()).toHaveTextContent("All");

    await apply();
    await expect(args.onValueChange).toHaveBeenCalledTimes(1);
    await expect(trigger()).toHaveTextContent("Broccoli, +5");
  },
};

export const ReportsInItemOrder: Story = {
  name: "Reports values in the order of items",
  args: { defaultValue: { type: "only", values: [] } },
  play: async ({ args, canvasElement }) => {
    const { open, apply, option } = setup(canvasElement);
    await open();
    await userEvent.click(option(/banana/i));
    await userEvent.click(option(/^apple/i));
    await apply();
    await expect(args.onValueChange).toHaveBeenCalledWith({
      type: "only",
      values: [apple, banana],
    });
  },
};

export const SkipsUnchangedApply: Story = {
  name: "Reports nothing for an unchanged Apply",
  play: async ({ args, canvasElement }) => {
    const { open, apply } = setup(canvasElement);
    await open();
    await apply();
    await expect(args.onValueChange).not.toHaveBeenCalled();
  },
};

export const DiscardsDraftOnDismiss: Story = {
  name: "Discards the draft on every dismissal",
  args: onlyBanana,
  play: async ({ args, canvasElement, step }) => {
    const { trigger, closed, open, option } = setup(canvasElement);
    const dismissals = {
      Escape: () => userEvent.keyboard("{Escape}"),
      "outside click": () => userEvent.click(canvasElement.ownerDocument.body),
      "trigger click": () => userEvent.click(trigger()),
    };

    for (const [name, dismiss] of Object.entries(dismissals)) {
      await step(name, async () => {
        await open();
        await userEvent.click(option(/^apple/i));
        await dismiss();
        await closed();
        await open();
        await expect(option(/^apple/i)).not.toBeChecked();
        await userEvent.keyboard("{Escape}");
        await closed();
      });
    }
    await expect(args.onValueChange).not.toHaveBeenCalled();
  },
};

export const NamesTheDialog: Story = {
  name: "Names the popover after the label",
  play: async ({ canvasElement }) => {
    const { body, open } = setup(canvasElement);
    await open();
    await expect(
      body.getByRole("dialog", { name: "Produce" })
    ).toBeInTheDocument();
  },
};

export const ShowsHowMuchIsTicked: Story = {
  name: "Shows on the All row how much is ticked",
  play: async ({ canvasElement }) => {
    const { open, option, all } = setup(canvasElement);
    await open();
    await expect(all()).toBeChecked();
    await userEvent.click(option(/banana/i));
    await expect(all()).toBePartiallyChecked();
    await userEvent.click(all());
    await expect(option(/banana/i)).toBeChecked();
    await userEvent.click(all());
    await expect(all()).not.toBeChecked();
    await expect(option(/banana/i)).not.toBeChecked();
  },
};

export const ReportsNoneAsEmptyList: Story = {
  name: "Reports an empty list with nothing ticked",
  play: async ({ args, canvasElement }) => {
    const { trigger, open, apply, all } = setup(canvasElement);
    await open();
    await userEvent.click(all());
    await apply();
    await expect(args.onValueChange).toHaveBeenCalledWith({
      type: "only",
      values: [],
    });
    await expect(trigger()).toHaveTextContent("None");
  },
};

export const ReportsEverythingAsAll: Story = {
  name: "Reports all with everything ticked",
  args: onlyBanana,
  play: async ({ args, canvasElement }) => {
    const { trigger, open, apply, all } = setup(canvasElement);
    await open();
    await userEvent.click(all());
    await apply();
    await expect(args.onValueChange).toHaveBeenCalledWith({ type: "all" });
    await expect(trigger()).toHaveTextContent("All");
  },
};

export const NamesHighestScoringSelection: Story = {
  name: "Names the highest-scoring selection first",
  args: { defaultValue: { type: "only", values: [apple, banana] } },
  play: async ({ canvasElement }) => {
    const { trigger } = setup(canvasElement);
    await expect(trigger()).toHaveTextContent("Banana, +1");
  },
};

export const NamesFirstSelectionInItemOrder: Story = {
  name: "Names the first item when not ordered by scent",
  args: {
    orderByScent: false,
    defaultValue: { type: "only", values: [banana, apple] },
  },
  play: async ({ canvasElement }) => {
    const { trigger } = setup(canvasElement);
    await expect(trigger()).toHaveTextContent("Apple, +1");
  },
};

export const OnlyLeavesOneTicked: Story = {
  ...NarrowingToOneOption,
  name: "Leaves a single option ticked after Only",
  play: async ({ args, canvasElement }) => {
    const { open, apply, option, only } = setup(canvasElement);
    await open();
    await only("Carrot");
    await expect(option(/carrot/i)).toBeChecked();
    await expect(option(/banana/i)).not.toBeChecked();
    await expect(args.onValueChange).not.toHaveBeenCalled();

    await apply();
    await expect(args.onValueChange).toHaveBeenCalledWith({
      type: "only",
      values: [produce[7]],
    });
  },
};

export const ListsEmptiedOptionsLast: Story = {
  ...OptionsEmptiedByOtherFilters,
  name: "Lists options scoring 0 last",
  play: async ({ canvasElement }) => {
    const { body, open, option } = setup(canvasElement);
    await open();
    const rows = body.getAllByRole("checkbox");
    await expect(rows.at(-2)).toBe(option(/banana/i));
    await expect(rows.at(-1)).toBe(option(/carrot/i));
  },
};

export const LocksEmptiedOptions: Story = {
  ...OptionsEmptiedByOtherFilters,
  name: "Keeps an emptied option's tick against direct changes",
  play: async ({ canvasElement }) => {
    const { body, open, option } = setup(canvasElement);
    await open();
    await userEvent.click(option(/banana/i), { pointerEventsCheck: 0 });
    await expect(option(/banana/i)).toBeChecked();
    await expect(
      body.queryByRole("button", { name: "Only Banana" })
    ).not.toBeInTheDocument();
  },
};

export const ChangesEmptiedOptionsInBulk: Story = {
  ...OptionsEmptiedByOtherFilters,
  name: "Changes emptied options through Only and All",
  play: async ({ canvasElement }) => {
    const { open, option, all, only } = setup(canvasElement);
    await open();
    await only("Apple");
    await expect(option(/banana/i)).not.toBeChecked();
    await userEvent.click(all());
    await expect(option(/banana/i)).toBeChecked();
    await expect(option(/carrot/i)).toBeChecked();
  },
};

export const FiltersBySubstring: Story = {
  name: "Filters options by substring, ignoring case",
  play: async ({ canvasElement }) => {
    const { body, open, option, search } = setup(canvasElement);
    await open();
    await userEvent.type(search(), "BERR");
    // The All row stays, alongside the one match.
    await expect(body.getAllByRole("checkbox")).toHaveLength(2);
    await expect(option(/blueberry/i)).toBeInTheDocument();

    await userEvent.clear(search());
    await userEvent.type(search(), "zzz");
    await expect(body.getByText("No results found.")).toBeInTheDocument();
  },
};

export const KeepsHiddenTicks: Story = {
  name: "Keeps ticks hidden by a search",
  args: { defaultValue: { type: "only", values: [apple] } },
  play: async ({ args, canvasElement }) => {
    const { open, apply, option, search } = setup(canvasElement);
    await open();
    await userEvent.click(option(/banana/i));
    await userEvent.type(search(), "zzz");
    await apply();
    await expect(args.onValueChange).toHaveBeenCalledWith({
      type: "only",
      values: [apple, banana],
    });
  },
};

export const OmitsSearchBox: Story = {
  name: "Omits the search box when not searchable",
  args: { searchable: false },
  play: async ({ canvasElement }) => {
    const { body, open } = setup(canvasElement);
    await open();
    await expect(body.queryByRole("searchbox")).not.toBeInTheDocument();
  },
};

export const OpensFromKeyboard: Story = {
  name: "Opens on Enter, Space, Up, and Down",
  play: async ({ canvasElement, step }) => {
    const { trigger, closed, search, focused } = setup(canvasElement);
    for (const key of ["{Enter}", " ", "{ArrowDown}", "{ArrowUp}"]) {
      await step(`opens with "${key}"`, async () => {
        trigger().focus();
        await userEvent.keyboard(key);
        await focused(search);
        await userEvent.keyboard("{Escape}");
        await closed();
        await focused(trigger);
      });
    }
  },
};

export const MovesWithArrowKeys: Story = {
  name: "Moves between rows with arrows, Home, and End",
  play: async ({ canvasElement }) => {
    const { open, option, all, search, focused } = setup(canvasElement);
    const press = (keys: string) => userEvent.keyboard(keys);
    await open();
    await focused(search);
    await press("{ArrowDown}");
    await focused(all);
    await press("{ArrowUp}");
    await focused(search);
    await press("{ArrowDown}{ArrowDown}");
    await focused(() => option(/banana/i));
    await press("{End}");
    await focused(() => option(/pineapple/i));
    await press("{ArrowDown}");
    await focused(() => option(/pineapple/i));
    await press("{Home}");
    await focused(all);
  },
};

export const ReachesOnlyWithRightArrow: Story = {
  name: "Reaches Only with Right and returns with Left",
  play: async ({ canvasElement }) => {
    const { body, open, option, focused } = setup(canvasElement);
    await open();
    option(/banana/i).focus();
    await userEvent.keyboard("{ArrowRight}");
    await focused(() => body.getByRole("button", { name: "Only Banana" }));
    await userEvent.keyboard("{ArrowLeft}");
    await focused(() => option(/banana/i));
  },
};

export const ListIsOneTabStop: Story = {
  name: "Treats the list as one tab stop",
  play: async ({ canvasElement }) => {
    const { body, open, option, search, focused } = setup(canvasElement);
    await open();
    await focused(search);
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    await userEvent.tab();
    await focused(() => body.getByRole("button", { name: "Apply" }));
    await userEvent.tab({ shift: true });
    await focused(() => option(/banana/i));
    await userEvent.tab({ shift: true });
    await focused(search);
  },
};

export const ScrollsInAShortSpace: Story = {
  name: "Keeps the focused row in view in a short space",
  play: async ({ canvasElement }) => {
    const { body, open, option, all, search, focused } = setup(canvasElement);
    await open();
    await focused(search);
    // Stands in for a short window, which limits the popover's height.
    body.getByRole("dialog").style.setProperty("--available-height", "14rem");

    let scroller: HTMLElement = option(/banana/i);
    while (getComputedStyle(scroller).overflowY !== "auto") {
      scroller = scroller.parentElement!;
    }
    // The popover animates to its new height.
    await waitFor(() =>
      expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight)
    );
    // Without this, Tab can't reach the scrolling region.
    await expect(scroller.querySelector('[tabindex="0"]')).not.toBeNull();

    // Up from the last row, no row may hide behind the pinned "All" row.
    await userEvent.keyboard("{ArrowDown}{End}");
    const doc = canvasElement.ownerDocument;
    while (doc.activeElement !== all()) {
      const row = doc.activeElement!;
      const { x, y, width, height } = row.getBoundingClientRect();
      const topmost = doc.elementFromPoint(x + width / 2, y + height / 2);
      await expect(row.contains(topmost)).toBe(true);
      await userEvent.keyboard("{ArrowUp}");
    }
  },
};

export const SearchesOnTyping: Story = {
  name: "Moves typing on a row to the search box",
  play: async ({ canvasElement }) => {
    const { open, option, search } = setup(canvasElement);
    await open();
    option(/banana/i).focus();
    await userEvent.keyboard("berr");
    await expect(search()).toHaveValue("berr");
  },
};

export const JumpsByFirstLetter: Story = {
  name: "Jumps by first letter without a search box",
  args: { searchable: false },
  play: async ({ canvasElement }) => {
    const { trigger, option, all, focused } = setup(canvasElement);
    trigger().focus();
    await userEvent.keyboard("{ArrowDown}");
    await focused(all);
    await userEvent.keyboard("g");
    await focused(() => option(/grapes/i));
  },
};

export const TogglesWithSpaceAndEnter: Story = {
  name: "Toggles the focused option with Space and Enter",
  play: async ({ canvasElement }) => {
    const { open, option } = setup(canvasElement);
    await open();
    option(/banana/i).focus();
    await userEvent.keyboard(" ");
    await expect(option(/banana/i)).not.toBeChecked();
    await userEvent.keyboard("{Enter}");
    await expect(option(/banana/i)).toBeChecked();
  },
};

export const AppliesWithModifierEnter: Story = {
  name: "Applies with Ctrl+Enter and returns focus",
  play: async ({ args, canvasElement }) => {
    const { trigger, closed, open, option, focused } = setup(canvasElement);
    await open();
    option(/banana/i).focus();
    await userEvent.keyboard(" ");
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await closed();
    await expect(args.onValueChange).toHaveBeenCalledTimes(1);
    await focused(trigger);
  },
};

export const FocusesEmptiedOptions: Story = {
  ...OptionsEmptiedByOtherFilters,
  name: "Focuses an emptied option without changing it",
  play: async ({ canvasElement }) => {
    const { open, option, search, focused } = setup(canvasElement);
    await open();
    await focused(search);
    await userEvent.keyboard("{ArrowDown}{End}");
    await focused(() => option(/carrot/i));
    await expect(option(/carrot/i)).toHaveAttribute("aria-disabled", "true");
    await userEvent.keyboard(" {Enter}");
    await expect(option(/carrot/i)).toBeChecked();
    await userEvent.keyboard("{ArrowUp}");
    await focused(() => option(/banana/i));
  },
};

export const SkipsEmptiedByFirstLetter: Story = {
  ...OptionsEmptiedByOtherFilters,
  name: "Skips emptied options when jumping by first letter",
  args: { ...OptionsEmptiedByOtherFilters.args, searchable: false },
  play: async ({ canvasElement }) => {
    const { trigger, option, all, focused } = setup(canvasElement);
    trigger().focus();
    await userEvent.keyboard("{ArrowDown}");
    await focused(all);
    // Carrot is emptied and is the only "C", so focus stays where it is.
    await userEvent.keyboard("c");
    await expect(all()).toHaveFocus();
  },
};
