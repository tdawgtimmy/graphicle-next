import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { ScentedSelect } from "@/components/ui/scented/scented-select";
import selectMeta from "./scented-select.stories";

const meta = {
  ...selectMeta,
  title: "ui/scented/ScentedSelect",
  tags: ["!dev", "!autodocs", "!manifest"],
} satisfies Meta<typeof ScentedSelect<Produce>>;

export default meta;

type Story = StoryObj<Meta<typeof ScentedSelect<Produce>>>;
type Produce = (typeof selectMeta.args.items)[number];

const [, banana] = selectMeta.args.items;

/** The list is portaled, so queries go through the document body. */
function setup(canvasElement: HTMLElement) {
  const body = within(canvasElement.ownerDocument.body);
  const control = () => body.getByRole("combobox", { name: /produce/i });
  const open = async () => {
    await userEvent.click(control());
    await body.findByRole("listbox");
  };
  return {
    body,
    control,
    open,
    pick: async (name: RegExp) => {
      await open();
      await userEvent.click(body.getByRole("option", { name }));
      await waitFor(() =>
        expect(body.queryByRole("listbox")).not.toBeInTheDocument()
      );
    },
  };
}

export const ReportsOneOption: Story = {
  name: "Reports the picked option as a one-item list",
  play: async ({ args, canvasElement }) => {
    const { control, pick } = setup(canvasElement);
    await expect(control()).toHaveTextContent("All");
    await pick(/banana/i);
    await expect(args.onValueChange).toHaveBeenLastCalledWith({
      type: "only",
      values: [banana],
    });
    await expect(control()).toHaveTextContent("Banana");
  },
};

export const ResetsToAll: Story = {
  name: "Reports all when All is picked",
  args: { defaultValue: { type: "only", values: [banana] } },
  play: async ({ args, canvasElement }) => {
    const { control, pick } = setup(canvasElement);
    await pick(/^all$/i);
    await expect(args.onValueChange).toHaveBeenLastCalledWith({
      type: "all",
    });
    await expect(control()).toHaveTextContent("All");
  },
};

export const ReadsNone: Story = {
  name: "Reads None with an empty selection",
  args: { defaultValue: { type: "only", values: [] } },
  play: async ({ canvasElement }) => {
    const { control } = setup(canvasElement);
    await expect(control()).toHaveTextContent("None");
  },
};

export const ListsHighestFirst: Story = {
  name: "Lists All, then options by count, highest first",
  play: async ({ canvasElement }) => {
    const { body, open } = setup(canvasElement);
    await open();
    const rows = body.getAllByRole("option");
    await expect(rows[0]).toHaveTextContent("All");
    await expect(rows[1]).toHaveTextContent("Banana340");
    await expect(rows.at(-1)).toHaveTextContent("Pineapple4");
  },
};

export const ListsInItemOrder: Story = {
  name: "Keeps the order of items when not ordered by scent",
  args: { orderByScent: false },
  play: async ({ canvasElement }) => {
    const { body, open } = setup(canvasElement);
    await open();
    const rows = body.getAllByRole("option");
    await expect(rows[1]).toHaveTextContent("Apple");
    await expect(rows.at(-1)).toHaveTextContent("Carrot");
  },
};

export const OmitsCounts: Story = {
  name: "Omits the counts when showCounts is false",
  args: { showCounts: false },
  play: async ({ canvasElement }) => {
    const { body, open } = setup(canvasElement);
    await open();
    await expect(
      body.getByRole("option", { name: "Banana" })
    ).toHaveTextContent(/^Banana$/);
  },
};

// Stands in for other filters having emptied Banana and Carrot.
const emptied: Story["args"] = {
  getItemScent: (item: Produce) =>
    item.label === "Banana" || item.label === "Carrot" ? 0 : item.count,
};

export const DisablesEmptiedOptions: Story = {
  name: "Lists options scoring 0 last and disabled",
  args: { ...emptied, orderByScent: false },
  play: async ({ args, canvasElement }) => {
    const { body, open } = setup(canvasElement);
    await open();
    const rows = body.getAllByRole("option");
    await expect(rows.at(-2)).toHaveTextContent("Banana");
    await expect(rows.at(-1)).toHaveTextContent("Carrot");
    await expect(rows.at(-2)).toHaveAttribute("aria-disabled", "true");
    await expect(rows.at(-1)).toHaveAttribute("aria-disabled", "true");

    await userEvent.click(rows.at(-1)!, { pointerEventsCheck: 0 });
    await expect(args.onValueChange).not.toHaveBeenCalled();
  },
};

export const RefusesEmptiedByKeyboard: Story = {
  name: "Refuses an option scoring 0 from the keyboard",
  args: emptied,
  play: async ({ args, canvasElement }) => {
    const { body, open } = setup(canvasElement);
    await open();
    await userEvent.keyboard("{End}");
    await waitFor(() =>
      expect(body.getByRole("option", { name: /carrot/i })).toHaveFocus()
    );
    await userEvent.keyboard("{Enter}");
    await expect(args.onValueChange).not.toHaveBeenCalled();
  },
};

export const KeepsEmptiedSelection: Story = {
  name: "Keeps a selected option that now scores 0",
  args: { ...emptied, defaultValue: { type: "only", values: [banana] } },
  play: async ({ args, canvasElement }) => {
    const { body, control, open } = setup(canvasElement);
    await expect(control()).toHaveTextContent("Banana");
    await open();
    const row = body.getByRole("option", { name: /banana/i });
    await expect(row).toHaveAttribute("aria-selected", "true");
    await expect(row).toHaveAttribute("aria-disabled", "true");
    await expect(args.onValueChange).not.toHaveBeenCalled();
  },
};

export const SkipsEmptiedByTypeahead: Story = {
  name: "Skips options scoring 0 when typing on the closed control",
  args: emptied,
  play: async ({ canvasElement }) => {
    const { body, control, open } = setup(canvasElement);
    // The list has to have been opened for the closed control to know it.
    await open();
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(body.queryByRole("listbox")).not.toBeInTheDocument()
    );
    control().focus();
    // Banana comes first of the "B" options, and is passed over.
    await userEvent.keyboard("b");
    await expect(control()).toHaveTextContent("Broccoli");
  },
};
