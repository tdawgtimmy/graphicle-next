import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { ScentedMultiSelect } from "@/components/ui/scented/scented-multiselect";

interface Produce {
  label: string;
  count: number;
}

const produce: Produce[] = [
  { label: "Apple", count: 120 },
  { label: "Banana", count: 340 },
  { label: "Blueberry", count: 8 },
  { label: "Grapes", count: 62 },
  { label: "Pineapple", count: 4 },
  { label: "Aubergine", count: 15 },
  { label: "Broccoli", count: 210 },
  { label: "Carrot", count: 90 },
];
const [apple, banana] = produce;

/**
 * A multiple-selection filter. Ticking options only edits a draft; nothing is
 * committed until Apply, and closing any other way discards the draft.
 */
const meta: Meta<typeof ScentedMultiSelect<Produce>> = {
  title: "ui/scented/ScentedMultiSelect",
  component: ScentedMultiSelect,
  tags: ["autodocs"],
  args: {
    label: "Produce",
    items: produce,
    getItemScent: (item: Produce) => item.count,
    getItemLabel: (item: Produce) => item.label,
    onValueChange: fn(),
  },
  argTypes: {
    labelPosition: {
      control: "inline-radio",
      options: ["inline", "above", "left"],
    },
  },
  parameters: {
    layout: "centered",
  },
} satisfies Meta<typeof ScentedMultiSelect<Produce>>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LabelAbove: Story = {
  name: 'labelPosition: "above"',
  args: { labelPosition: "above" },
};

export const LabelLeft: Story = {
  name: 'labelPosition: "left"',
  args: { labelPosition: "left" },
};

export const WithoutCounts: Story = {
  name: "showCounts: false",
  args: { showCounts: false },
};

export const OrderedByInsertion: Story = {
  name: "orderByScent: false (insertion order)",
  args: { orderByScent: false },
};

/** The popover is portalled, so queries go through the document body. */
function setup(canvasElement: HTMLElement) {
  const body = within(canvasElement.ownerDocument.body);
  return {
    body,
    trigger: () => body.getByRole("button", { name: /produce/i }),
    option: (name: RegExp) => body.getByRole("checkbox", { name }),
    open: async () => {
      await userEvent.click(body.getByRole("button", { name: /produce/i }));
      await body.findByRole("dialog");
    },
    closed: () =>
      waitFor(() => expect(body.queryByRole("dialog")).not.toBeInTheDocument()),
  };
}

export const WithoutSearch: Story = {
  name: "searchable: false",
  args: { searchable: false },
  play: async ({ canvasElement }) => {
    const { body, open, option } = setup(canvasElement);
    await open();
    await expect(body.queryByRole("searchbox")).not.toBeInTheDocument();
    await userEvent.click(option(/banana/i));
    await expect(option(/banana/i)).not.toBeChecked();
  },
};

export const WithSelection: Story = {
  args: {
    defaultValue: { type: "only", values: [apple, banana] },
  },
  play: async ({ canvasElement }) => {
    const { trigger, open, option } = setup(canvasElement);
    // Banana has the highest score, so it is listed, and named, first.
    await expect(trigger()).toHaveTextContent("Banana, +1");
    await open();
    await expect(option(/banana/i)).toBeChecked();
    await expect(option(/^apple/i)).toBeChecked();
  },
};

export const SummaryInInsertionOrder: Story = {
  name: "orderByScent: false, should name the first ticked option as listed",
  args: {
    orderByScent: false,
    defaultValue: { type: "only", values: [banana, apple] },
  },
  play: async ({ canvasElement }) => {
    const { trigger } = setup(canvasElement);
    await expect(trigger()).toHaveTextContent("Apple, +1");
  },
};

export const CommitsOnApply: Story = {
  name: "when Apply is clicked, should commit the draft once",
  play: async ({ args, canvasElement }) => {
    const { body, trigger, open, option, closed } = setup(canvasElement);
    await open();
    // Everything starts ticked.
    await userEvent.click(option(/banana/i));
    await userEvent.click(option(/^apple/i));
    await expect(args.onValueChange).not.toHaveBeenCalled();
    await expect(trigger()).toHaveTextContent("All");

    await userEvent.click(body.getByRole("button", { name: "Apply" }));
    await closed();
    await expect(args.onValueChange).toHaveBeenCalledTimes(1);
    // In the order of `items`, not the order ticked.
    await expect(args.onValueChange).toHaveBeenCalledWith({
      type: "only",
      values: produce.slice(2),
    });
    await expect(trigger()).toHaveTextContent("Broccoli, +5");
  },
};

export const Only: Story = {
  name: 'when "Only" is clicked, should leave just that option ticked',
  args: {
    defaultValue: { type: "only", values: [apple, banana] },
  },
  play: async ({ args, canvasElement }) => {
    const { body, open, option, closed } = setup(canvasElement);
    await open();
    // The button only takes pointer events while its row is hovered, and a
    // simulated pointer doesn't trigger CSS :hover.
    await userEvent.click(body.getByRole("button", { name: "Only Carrot" }), {
      pointerEventsCheck: 0,
    });
    await expect(option(/carrot/i)).toBeChecked();
    await expect(option(/banana/i)).not.toBeChecked();
    await expect(option(/^apple/i)).not.toBeChecked();
    await expect(args.onValueChange).not.toHaveBeenCalled();

    await userEvent.click(body.getByRole("button", { name: "Apply" }));
    await closed();
    await expect(args.onValueChange).toHaveBeenCalledWith({
      type: "only",
      values: [produce[7]],
    });
  },
};

export const Keyboard: Story = {
  name: "should be fully usable from the keyboard",
  play: async ({ args, canvasElement, step }) => {
    const { body, trigger, option, closed } = setup(canvasElement);
    const search = () => body.getByRole("searchbox");
    const only = (name: string) =>
      body.getByRole("button", { name: `Only ${name}` });
    const press = (keys: string) => userEvent.keyboard(keys);
    const focused = (element: () => HTMLElement) =>
      waitFor(() => expect(element()).toHaveFocus());

    for (const key of ["{Enter}", " ", "{ArrowDown}", "{ArrowUp}"]) {
      await step(`opens with "${key}"`, async () => {
        trigger().focus();
        await press(key);
        await focused(search);
        await press("{Escape}");
        await closed();
        await focused(trigger);
      });
    }

    await step("arrows move through the rows, All included", async () => {
      await press("{Enter}");
      await focused(search);
      await press("{ArrowDown}");
      await focused(() => option(/^all$/i));
      await press("{ArrowUp}");
      await focused(search);
      await press("{ArrowDown}{ArrowDown}");
      await focused(() => option(/banana/i));
      await press("{End}");
      await focused(() => option(/pineapple/i));
      await press("{ArrowDown}");
      await focused(() => option(/pineapple/i));
      await press("{Home}");
      await focused(() => option(/^all$/i));
    });

    await step("Right reaches Only, Left returns", async () => {
      await press("{ArrowDown}{ArrowRight}");
      await focused(() => only("Banana"));
      await press("{ArrowLeft}");
      await focused(() => option(/banana/i));
    });

    await step("the list is a single tab stop", async () => {
      await userEvent.tab();
      await focused(() => body.getByRole("button", { name: "Apply" }));
      await userEvent.tab({ shift: true });
      await focused(() => option(/banana/i));
      await userEvent.tab({ shift: true });
      await focused(search);
      await userEvent.tab();
      await focused(() => option(/banana/i));
    });

    await step("typing on a row searches", async () => {
      await press("berr");
      await expect(search()).toHaveValue("berr");
      await userEvent.clear(search());
    });

    await step("Space and Enter toggle, Ctrl+Enter applies", async () => {
      await press("{ArrowDown}{ArrowDown} ");
      await expect(option(/banana/i)).not.toBeChecked();
      await press("{Enter}");
      await expect(option(/banana/i)).toBeChecked();
      await press("{ArrowRight}{Enter}");
      await expect(option(/broccoli/i)).not.toBeChecked();
      await expect(args.onValueChange).not.toHaveBeenCalled();

      await press("{Control>}{Enter}{/Control}");
      await closed();
      await expect(args.onValueChange).toHaveBeenCalledWith({
        type: "only",
        values: [banana],
      });
      await focused(trigger);
    });
  },
};

export const KeyboardWithoutSearch: Story = {
  name: "searchable: false, should open on All and jump by first letter",
  args: { searchable: false },
  play: async ({ canvasElement }) => {
    const { trigger, option } = setup(canvasElement);
    const focused = (element: () => HTMLElement) =>
      waitFor(() => expect(element()).toHaveFocus());

    trigger().focus();
    await userEvent.keyboard("{ArrowDown}");
    await focused(() => option(/^all$/i));
    await userEvent.keyboard("{ArrowUp}");
    await focused(() => option(/^all$/i));
    await userEvent.keyboard("g");
    await focused(() => option(/grapes/i));
  },
};

export const DiscardsOnDismiss: Story = {
  name: "when dismissed without Apply, should discard the draft",
  args: {
    defaultValue: { type: "only", values: [banana] },
  },
  play: async ({ args, canvasElement, step }) => {
    const { trigger, open, option, closed } = setup(canvasElement);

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
        await expect(option(/banana/i)).toBeChecked();
        await userEvent.keyboard("{Escape}");
        await closed();
      });
    }

    await expect(args.onValueChange).not.toHaveBeenCalled();
  },
};

export const AllRow: Story = {
  name: 'the "All" row should show and set how much is ticked',
  play: async ({ args, canvasElement }) => {
    const { body, trigger, open, option, closed } = setup(canvasElement);
    const all = () => option(/^all$/i);
    const apply = async () => {
      await userEvent.click(body.getByRole("button", { name: "Apply" }));
      await closed();
    };

    await open();
    await expect(all()).toBeChecked();
    await userEvent.click(option(/banana/i));
    await expect(all()).toBePartiallyChecked();
    await userEvent.click(all());
    await expect(option(/banana/i)).toBeChecked();
    await userEvent.click(all());
    await expect(option(/banana/i)).not.toBeChecked();
    await apply();
    await expect(args.onValueChange).toHaveBeenLastCalledWith({
      type: "only",
      values: [],
    });
    await expect(trigger()).toHaveTextContent("None");

    await open();
    await userEvent.click(all());
    await apply();
    await expect(args.onValueChange).toHaveBeenLastCalledWith({ type: "all" });
    await expect(trigger()).toHaveTextContent("All");
  },
};

/** Banana and Carrot have been emptied by some other filter. */
const emptied = new Set(["Banana", "Carrot"]);

export const EmptiedOptions: Story = {
  name: "options scoring 0 should be listed last and disabled",
  args: {
    getItemScent: (item: Produce) => (emptied.has(item.label) ? 0 : item.count),
    defaultValue: { type: "only", values: [apple, banana] },
  },
  play: async ({ canvasElement }) => {
    const { body, trigger, open, option } = setup(canvasElement);
    // Banana is emptied and listed last, so Apple is named.
    await expect(trigger()).toHaveTextContent("Apple, +1");
    await open();
    const rows = body.getAllByRole("checkbox");
    await expect(rows.at(-2)).toBe(option(/banana/i));
    await expect(rows.at(-1)).toBe(option(/carrot/i));

    // Keeps its tick, and the user can't change it or pick it alone.
    await userEvent.click(option(/banana/i), { pointerEventsCheck: 0 });
    await expect(option(/banana/i)).toBeChecked();
    await expect(
      body.queryByRole("button", { name: "Only Banana" })
    ).not.toBeInTheDocument();

    // "Only" and "All" can.
    await userEvent.click(body.getByRole("button", { name: "Only Apple" }), {
      pointerEventsCheck: 0,
    });
    await expect(option(/banana/i)).not.toBeChecked();
    await userEvent.click(option(/^all$/i));
    await expect(option(/banana/i)).toBeChecked();
    await expect(option(/carrot/i)).toBeChecked();
  },
};

export const Search: Story = {
  name: "when searching, should filter by substring and keep hidden ticks",
  args: {
    defaultValue: { type: "only", values: [apple] },
  },
  play: async ({ args, canvasElement }) => {
    const { body, open, option } = setup(canvasElement);
    await open();
    await userEvent.click(option(/banana/i));

    const search = body.getByRole("searchbox", { name: "Search Produce" });
    await userEvent.type(search, "BERR");
    // The "All" row stays, alongside the one match.
    await expect(body.getAllByRole("checkbox")).toHaveLength(2);
    await expect(option(/blueberry/i)).toBeInTheDocument();

    await userEvent.clear(search);
    await userEvent.type(search, "zzz");
    await expect(body.getByText("No results found.")).toBeInTheDocument();

    await userEvent.click(body.getByRole("button", { name: "Apply" }));
    await expect(args.onValueChange).toHaveBeenCalledWith({
      type: "only",
      values: [apple, banana],
    });
  },
};
