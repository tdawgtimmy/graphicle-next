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

/**
 * A multiple-selection list where each option shows an embedded "scent" bar
 * scaled to a count. Ticking options only edits a draft; nothing is committed
 * until Apply, and closing any other way discards the draft.
 */
const meta: Meta<typeof ScentedMultiSelect<Produce>> = {
  title: "ui/scented/ScentedMultiSelect",
  component: ScentedMultiSelect,
  tags: ["autodocs"],
  args: {
    items: produce,
    getItemScent: (item: Produce) => item.count,
    getItemLabel: (item: Produce) => item.label,
    label: "Produce",
    className: "w-48",
    onValueChange: fn(),
  },
  parameters: {
    layout: "centered",
  },
} satisfies Meta<typeof ScentedMultiSelect<Produce>>;

export default meta;

type Story = StoryObj<typeof meta>;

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

export const Default: Story = {};

export const WithSelection: Story = {
  args: {
    defaultValue: [produce[1], produce[6]],
  },
  play: async ({ canvasElement }) => {
    const { trigger, open, option } = setup(canvasElement);
    await expect(trigger()).toHaveTextContent("2");
    await open();
    await expect(option(/banana/i)).toBeChecked();
    await expect(option(/^apple/i)).not.toBeChecked();
  },
};

export const OrderedByInsertion: Story = {
  name: "orderByScent: false (insertion order)",
  args: {
    orderByScent: false,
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
    await expect(trigger()).not.toHaveTextContent("2");

    await userEvent.click(body.getByRole("button", { name: "Apply" }));
    await closed();
    await expect(args.onValueChange).toHaveBeenCalledTimes(1);
    await expect(args.onValueChange).toHaveBeenCalledWith([
      produce[1],
      produce[0],
    ]);
    await expect(trigger()).toHaveTextContent("2");
  },
};

export const DiscardsOnDismiss: Story = {
  name: "when dismissed without Apply, should discard the draft",
  args: {
    defaultValue: [produce[1]],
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
  name: "when Clear is clicked, should only empty the draft until Apply",
  args: {
    defaultValue: [produce[1]],
  },
  play: async ({ args, canvasElement }) => {
    const { body, trigger, open, option, closed } = setup(canvasElement);
    await open();
    await userEvent.click(body.getByRole("button", { name: "Clear" }));
    await expect(option(/banana/i)).not.toBeChecked();
    await expect(args.onValueChange).not.toHaveBeenCalled();
    await expect(trigger()).toHaveTextContent("1");

    await userEvent.click(body.getByRole("button", { name: "Apply" }));
    await closed();
    await expect(args.onValueChange).toHaveBeenCalledWith([]);
    await expect(trigger()).not.toHaveTextContent("1");
  },
};

export const Search: Story = {
  name: "when searching, should filter by substring and keep hidden ticks",
  play: async ({ args, canvasElement }) => {
    const { body, open, option } = setup(canvasElement);
    await open();
    await userEvent.click(option(/banana/i));

    const search = body.getByRole("searchbox", { name: "Search options" });
    await userEvent.type(search, "BERR");
    await expect(body.getAllByRole("checkbox")).toHaveLength(1);
    await expect(option(/blueberry/i)).toBeInTheDocument();

    await userEvent.clear(search);
    await userEvent.type(search, "zzz");
    await expect(body.getByText("No results found.")).toBeInTheDocument();

    await userEvent.click(body.getByRole("button", { name: "Apply" }));
    await expect(args.onValueChange).toHaveBeenCalledWith([produce[1]]);
  },
};
