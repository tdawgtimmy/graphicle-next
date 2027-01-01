import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn, userEvent, within } from "storybook/test";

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
const [apple, banana, , , , , broccoli] = produce;

/**
 * A scented widget is an interface control with a small visualization built in to help people find their way through a body of information.
 * See [Scented Widgets: Improving Navigation Cues with Embedded Visualizations](https://ieeexplore.ieee.org/abstract/document/4376132)
 *
 * `ScentedMultiSelect` is a filter for choosing several options at once.
 * Each option shows a bar and count of items falling into that category as the "scent".
 * The intent is to provide hints about proportions within the dataset and the impact of filtering by each selection.
 */
const meta = {
  title: "ui/scented/ScentedMultiSelect",
  component: ScentedMultiSelect,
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

type Story = StoryObj<Meta<typeof ScentedMultiSelect<Produce>>>;

/** Opens the list, which is portaled to the document body. */
const openList: Story["play"] = async ({ canvasElement }) => {
  const body = within(canvasElement.ownerDocument.body);
  await userEvent.click(body.getByRole("button", { name: /produce/i }));
};

export const Default: Story = {};

export const WithoutSearch: Story = {
  args: { searchable: false },
  play: openList,
};

export const NarrowingToOneOption: Story = {
  args: {
    defaultValue: { type: "only", values: [apple, banana, broccoli] },
  },
};

export const OptionsEmptiedByOtherFilters: Story = {
  args: {
    getItemScent: (item: Produce) =>
      item.label === "Banana" || item.label === "Carrot" ? 0 : item.count,
  },
  play: openList,
};

export const PlacingTheLabel: Story = {
  render: (args) => (
    <div className="flex flex-col items-start gap-4">
      <ScentedMultiSelect {...args} labelPosition="inline" />
      <ScentedMultiSelect {...args} labelPosition="above" />
      <ScentedMultiSelect {...args} labelPosition="left" />
    </div>
  ),
};
