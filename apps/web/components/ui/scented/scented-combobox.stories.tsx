import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";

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

/**
 * `ScentedCombobox` is a single-choice filter that shows a count and a bar on each option, to help people compare choices before making one.
 * `getItemScent` supplies the count, and options are listed highest first unless `orderByScent` is `false`.
 *
 * An "All" row clears the filter.
 * The value is `{ type: "all" }` or `{ type: "only", values }`, ready to filter your data with `matchesSelection`.
 *
 * For several choices, use `ScentedMultiSelect`.
 */
const meta = {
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
    // Inherited from Combobox. The page covers what the scented version adds.
    controls: {
      exclude: [
        "actionsRef",
        "autoComplete",
        "autoHighlight",
        "highlightItemOnHover",
        "onInputValueChange",
        "onOpenChange",
      ],
    },
  },
} satisfies Meta<typeof ScentedCombobox<Produce>>;

export default meta;

type Story = StoryObj<Meta<typeof ScentedCombobox<Produce>>>;

/** Open the list to compare the options by their counts and bars. */
export const Default: Story = {};

/**
 * The label sits inside the control by default.
 * Use `labelPosition` to put it above or to the left of the control when your layout calls for it.
 */
export const PlacingTheLabel: Story = {
  render: (args) => (
    <div className="flex flex-col items-start gap-4">
      <ScentedCombobox {...args} labelPosition="inline" />
      <ScentedCombobox {...args} labelPosition="above" />
      <ScentedCombobox {...args} labelPosition="left" />
    </div>
  ),
};
