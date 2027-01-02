import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";

import { ScentedBinary } from "@/components/ui/scented/scented-binary";

const counts = new Map([
  [true, 128],
  [false, 42],
]);

/**
 * `ScentedBinary` is a filter for an attribute with two options, such as yes or no.
 * A bar shows how the items split between them as its "scent".
 */
const meta = {
  title: "ui/scented/ScentedBinary",
  component: ScentedBinary,
  args: {
    label: "Accepting patients",
    items: [true, false],
    getItemScent: (item: boolean) => counts.get(item) ?? 0,
    getItemLabel: (item: boolean) => (item ? "Yes" : "No"),
    onValueChange: fn(),
  },
  argTypes: {
    orientation: {
      control: "inline-radio",
      options: ["horizontal", "vertical"],
    },
    barLength: { control: "inline-radio", options: ["proportion", "fill"] },
    labelPosition: { control: "inline-radio", options: ["above", "left"] },
  },
  parameters: {
    layout: "centered",
  },
} satisfies Meta<typeof ScentedBinary<boolean>>;

export default meta;

type Story = StoryObj<Meta<typeof ScentedBinary<boolean>>>;

export const Default: Story = {};

export const Selected: Story = {
  args: { defaultValue: { type: "only", values: [true] } },
};

export const Vertical: Story = {
  args: { ...Selected.args, orientation: "vertical" },
};

export const VerticalFill: Story = {
  args: { ...Vertical.args, barLength: "fill" },
};

export const WithoutCounts: Story = {
  args: { ...Selected.args, showCounts: false },
};

export const OptionEmptiedByOtherFilters: Story = {
  args: { getItemScent: (item: boolean) => (item ? 128 : 0) },
};

export const LabelOnTheLeft: Story = {
  args: { ...Selected.args, labelPosition: "left" },
};
