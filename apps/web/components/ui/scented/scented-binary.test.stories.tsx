import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { ScentedBinary } from "@/components/ui/scented/scented-binary";
import binaryMeta, { Selected } from "./scented-binary.stories";

const meta = {
  ...binaryMeta,
  title: "ui/scented/ScentedBinary",
  tags: ["!dev", "!autodocs", "!manifest"],
} satisfies Meta<typeof ScentedBinary<boolean>>;

export default meta;

type Story = StoryObj<Meta<typeof ScentedBinary<boolean>>>;

function setup(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  canvas.getByRole("radiogroup", { name: "Accepting patients" });
  return {
    yes: canvas.getByRole("radio", { name: /yes/i }),
    no: canvas.getByRole("radio", { name: /no/i }),
    clear: () => canvas.queryByRole("button", { name: /clear/i }),
    bars: () =>
      Array.from(
        canvasElement.querySelectorAll<HTMLElement>(
          "[data-slot=scented-binary-bar]"
        )
      ),
  };
}

export const PicksAndClears: Story = {
  name: "Reports a pick, and all on Clear",
  play: async ({ args, canvasElement }) => {
    const { yes, no, clear } = setup(canvasElement);
    await expect(yes).not.toBeChecked();
    await expect(no).not.toBeChecked();
    await expect(clear()).not.toBeInTheDocument();
    await userEvent.click(no);
    await expect(args.onValueChange).toHaveBeenLastCalledWith({
      type: "only",
      values: [false],
    });
    await expect(no).toBeChecked();
    // It fades in, so it isn't there to be found for a moment.
    await waitFor(() => expect(clear()).toBeInTheDocument());
    await userEvent.click(clear()!);
    await expect(args.onValueChange).toHaveBeenLastCalledWith({ type: "all" });
    await expect(no).not.toBeChecked();
    await expect(yes).toHaveFocus();
  },
};

export const SelectsByArrow: Story = {
  name: "Selects with the arrow keys, and reaches Clear with Tab",
  play: async ({ args, canvasElement }) => {
    const { yes, no, clear } = setup(canvasElement);
    await userEvent.tab();
    await expect(yes).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(no).toHaveFocus();
    await expect(args.onValueChange).toHaveBeenLastCalledWith({
      type: "only",
      values: [false],
    });
    await waitFor(() => expect(clear()).toBeInTheDocument());
    await userEvent.tab();
    await expect(clear()).toHaveFocus();
  },
};

export const SplitsOneBar: Story = {
  name: "Splits one bar in proportion, darkening the selected part",
  ...{ args: Selected.args },
  play: async ({ canvasElement }) => {
    const [yes, no] = setup(canvasElement).bars();
    const ratio =
      yes.getBoundingClientRect().width / no.getBoundingClientRect().width;
    await expect(ratio).toBeCloseTo(128 / 42, 0);
    await expect(yes).toHaveClass("bg-primary");
    await expect(no).not.toHaveClass("bg-primary");
  },
};

export const RefusesEmptied: Story = {
  name: "Disables an option scoring 0, and draws no bar for it",
  args: { getItemScent: (item: boolean) => (item ? 128 : 0) },
  play: async ({ args, canvasElement }) => {
    const { no, bars } = setup(canvasElement);
    await userEvent.click(no, { pointerEventsCheck: 0 });
    await expect(no).not.toBeChecked();
    await expect(args.onValueChange).not.toHaveBeenCalled();
    await expect(bars()).toHaveLength(1);
  },
};

export const KeepsEmptiedChoice: Story = {
  name: "Keeps a selected option that now scores 0 checked",
  args: {
    getItemScent: (item: boolean) => (item ? 128 : 0),
    defaultValue: { type: "only", values: [false] },
  },
  play: async ({ canvasElement }) => {
    const { no, clear } = setup(canvasElement);
    await expect(no).toBeChecked();
    await expect(clear()).toBeInTheDocument();
  },
};

export const KeepsCountsReadable: Story = {
  name: "Keeps counts in the names when they are hidden",
  args: { showCounts: false },
  play: async ({ canvasElement }) => {
    const { yes } = setup(canvasElement);
    await expect(yes).toHaveAccessibleName(/128/);
  },
};

export const MeasuresVerticalBars: Story = {
  name: "Sizes vertical bars by share, or against the larger one",
  render: (args) => (
    <div>
      <ScentedBinary {...args} orientation="vertical" />
      <ScentedBinary {...args} orientation="vertical" barLength="fill" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const [yesShare, noShare, yesFill, noFill] = Array.from(
      canvasElement.querySelectorAll<HTMLElement>(
        "[data-slot=scented-binary-bar]"
      ),
      (bar) => parseFloat(bar.style.width)
    );
    await expect(yesShare + noShare).toBeCloseTo(100);
    await expect(yesFill).toBe(100);
    await expect(noFill).toBeCloseTo((42 / 128) * 100);
  },
};

export const PassesItemIndexAndArray: Story = {
  name: "Calls getItemScent and getItemLabel with item, index, and array",
  args: {
    getItemScent: fn((_item: boolean, index: number) => 10 - index),
    getItemLabel: fn((item: boolean) => (item ? "Yes" : "No")),
  },
  play: async ({ args }) => {
    for (const callback of [args.getItemScent, args.getItemLabel]) {
      await expect(callback).toHaveBeenCalledWith(true, 0, args.items);
      await expect(callback).toHaveBeenCalledWith(false, 1, args.items);
    }
  },
};
