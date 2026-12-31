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
    await expect(option(/banana/i)).toBeChecked();
  },
};

export const WithSelection: Story = {
  args: {
    defaultValue: { type: "only", values: [apple, banana] },
  },
  play: async ({ canvasElement }) => {
    const { trigger, open, option } = setup(canvasElement);
    await expect(trigger()).toHaveTextContent("Apple, +1");
    await open();
    await expect(option(/banana/i)).toBeChecked();
    await expect(option(/^apple/i)).toBeChecked();
  },
};

export const CommitsOnApply: Story = {
  name: "when Apply is clicked, should commit the draft once",
  play: async ({ args, canvasElement }) => {
    const { body, trigger, open, option, closed } = setup(canvasElement);
    await open();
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
      values: [apple, banana],
    });
    await expect(trigger()).toHaveTextContent("Apple, +1");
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

export const ClearNeedsApply: Story = {
  name: "when Clear is applied, should report all",
  args: {
    defaultValue: { type: "only", values: [banana] },
  },
  play: async ({ args, canvasElement }) => {
    const { body, trigger, open, option, closed } = setup(canvasElement);
    await open();
    await userEvent.click(body.getByRole("button", { name: "Clear" }));
    await expect(option(/banana/i)).not.toBeChecked();
    await expect(args.onValueChange).not.toHaveBeenCalled();
    await expect(trigger()).toHaveTextContent("Banana");

    await userEvent.click(body.getByRole("button", { name: "Apply" }));
    await closed();
    await expect(args.onValueChange).toHaveBeenCalledWith({ type: "all" });
    await expect(trigger()).toHaveTextContent("All");
  },
};

export const EmptyMeansNone: Story = {
  name: "emptyMeansAll: false",
  args: {
    emptyMeansAll: false,
    defaultValue: { type: "only", values: [banana] },
  },
  play: async ({ args, canvasElement }) => {
    const { body, trigger, open, closed } = setup(canvasElement);
    await open();
    await userEvent.click(body.getByRole("button", { name: "Clear" }));
    await userEvent.click(body.getByRole("button", { name: "Apply" }));
    await closed();
    await expect(args.onValueChange).toHaveBeenCalledWith({
      type: "only",
      values: [],
    });
    await expect(trigger()).toHaveTextContent("None");
  },
};

export const Search: Story = {
  name: "when searching, should filter by substring and keep hidden ticks",
  play: async ({ args, canvasElement }) => {
    const { body, open, option } = setup(canvasElement);
    await open();
    await userEvent.click(option(/banana/i));

    const search = body.getByRole("searchbox", { name: "Search Produce" });
    await userEvent.type(search, "BERR");
    await expect(body.getAllByRole("checkbox")).toHaveLength(1);
    await expect(option(/blueberry/i)).toBeInTheDocument();

    await userEvent.clear(search);
    await userEvent.type(search, "zzz");
    await expect(body.getByText("No results found.")).toBeInTheDocument();

    await userEvent.click(body.getByRole("button", { name: "Apply" }));
    await expect(args.onValueChange).toHaveBeenCalledWith({
      type: "only",
      values: [banana],
    });
  },
};
