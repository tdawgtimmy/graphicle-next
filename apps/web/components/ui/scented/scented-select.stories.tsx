import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { ScentedSelect } from "@/components/ui/scented/scented-select";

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
 * A single-selection filter where each option shows its count and a "scent" bar.
 */
const meta: Meta<typeof ScentedSelect<Produce>> = {
  title: "ui/scented/ScentedSelect",
  component: ScentedSelect,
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
} satisfies Meta<typeof ScentedSelect<Produce>>;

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
    await expect(control()).toHaveTextContent("All");

    await pick(/banana/i);
    await expect(args.onValueChange).toHaveBeenLastCalledWith({
      type: "only",
      values: [banana],
    });
    await expect(control()).toHaveTextContent("Banana");

    await pick(/^all$/i);
    await expect(args.onValueChange).toHaveBeenLastCalledWith({
      type: "all",
    });
    await expect(control()).toHaveTextContent("All");
  },
};

export const EmptyMeansNone: Story = {
  name: "emptyMeansAll: false",
  args: {
    emptyMeansAll: false,
    defaultValue: { type: "only", values: [apple] },
  },
  play: async ({ args, canvasElement }) => {
    const { control, pick } = setup(canvasElement);
    await pick(/^none$/i);
    await expect(args.onValueChange).toHaveBeenLastCalledWith({
      type: "only",
      values: [],
    });
    await expect(control()).toHaveTextContent("None");
  },
};
