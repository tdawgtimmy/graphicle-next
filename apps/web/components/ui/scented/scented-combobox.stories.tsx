import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { ScentedCombobox } from "@/components/ui/scented/scented-combobox";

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
const [, banana] = produce;

/**
 * A searchable single-selection filter where each option shows its count and a
 * "scent" bar.
 */
const meta: Meta<typeof ScentedCombobox<Produce>> = {
  title: "ui/scented/ScentedCombobox",
  component: ScentedCombobox,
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
} satisfies Meta<typeof ScentedCombobox<Produce>>;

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

/** The list is portalled, so queries go through the document body. */
function setup(canvasElement: HTMLElement) {
  const body = within(canvasElement.ownerDocument.body);
  const control = () => body.getByRole("combobox", { name: /produce/i });
  return {
    control,
    pick: async (name: RegExp) => {
      await userEvent.click(control());
      await userEvent.click(await body.findByRole("option", { name }));
      await waitFor(() =>
        expect(body.queryByRole("listbox")).not.toBeInTheDocument()
      );
    },
  };
}

export const SelectsAndResets: Story = {
  name: 'when "All" is picked, should report all again',
  play: async ({ args, canvasElement }) => {
    const { control, pick } = setup(canvasElement);
    await expect(control()).toHaveValue("");
    await expect(control()).toHaveAttribute("placeholder", "All");

    await pick(/banana/i);
    await expect(args.onValueChange).toHaveBeenLastCalledWith({
      type: "only",
      values: [banana],
    });
    await expect(control()).toHaveValue("Banana");

    await pick(/^all$/i);
    await expect(args.onValueChange).toHaveBeenLastCalledWith({
      type: "all",
    });
    await expect(control()).toHaveValue("");
    await expect(control()).toHaveAttribute("placeholder", "All");
  },
};

export const StartsWithNothing: Story = {
  name: 'when nothing is selected, should read "None" until "All" is picked',
  args: {
    defaultValue: { type: "only", values: [] },
  },
  play: async ({ args, canvasElement }) => {
    const { control, pick } = setup(canvasElement);
    await expect(control()).toHaveAttribute("placeholder", "None");
    await pick(/^all$/i);
    await expect(args.onValueChange).toHaveBeenCalledWith({ type: "all" });
  },
};

export const SingleTabStop: Story = {
  name: "should be one tab stop, without the caret",
  play: async ({ canvasElement }) => {
    const { control } = setup(canvasElement);
    await userEvent.tab();
    await expect(control()).toHaveFocus();
    await userEvent.tab();
    await expect(canvasElement.ownerDocument.body).toHaveFocus();
  },
};

export const Search: Story = {
  name: "when searching, should filter and report no matches",
  play: async ({ canvasElement }) => {
    const { control } = setup(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(control());
    await userEvent.type(control(), "berr");
    await waitFor(() => expect(body.getAllByRole("option")).toHaveLength(1));
    await userEvent.clear(control());
    await userEvent.type(control(), "zzz");
    await expect(await body.findByText("No results found.")).toBeVisible();
  },
};
