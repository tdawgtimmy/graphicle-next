import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { ScentedCombobox } from "@/components/ui/scented/scented-combobox";
import comboboxMeta from "./scented-combobox.stories";

const meta = {
  ...comboboxMeta,
  title: "ui/scented/ScentedCombobox",
  tags: ["!dev", "!autodocs", "!manifest"],
} satisfies Meta<typeof ScentedCombobox<Produce>>;

export default meta;

type Story = StoryObj<Meta<typeof ScentedCombobox<Produce>>>;
type Produce = (typeof comboboxMeta.args.items)[number];

const [, banana] = comboboxMeta.args.items;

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
    await expect(control()).toHaveAttribute("placeholder", "All");
    await pick(/banana/i);
    await expect(args.onValueChange).toHaveBeenLastCalledWith({
      type: "only",
      values: [banana],
    });
    await expect(control()).toHaveValue("Banana");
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
    await expect(control()).toHaveValue("");
    await expect(control()).toHaveAttribute("placeholder", "All");
  },
};

export const ReadsNone: Story = {
  name: "Reads None with an empty selection",
  args: { defaultValue: { type: "only", values: [] } },
  play: async ({ canvasElement }) => {
    const { control } = setup(canvasElement);
    await expect(control()).toHaveAttribute("placeholder", "None");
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

export const SingleTabStop: Story = {
  name: "Is one tab stop, without the caret",
  play: async ({ canvasElement }) => {
    const { control } = setup(canvasElement);
    await userEvent.tab();
    await expect(control()).toHaveFocus();
    await userEvent.tab();
    await expect(canvasElement.ownerDocument.body).toHaveFocus();
  },
};

export const SearchesOptionsOnly: Story = {
  name: "Leaves the All row out of search results",
  play: async ({ canvasElement }) => {
    const { body, control, open } = setup(canvasElement);
    await open();
    await userEvent.type(control(), "berr");
    await waitFor(() => expect(body.getAllByRole("option")).toHaveLength(1));
    await userEvent.clear(control());
    await userEvent.type(control(), "zzz");
    await expect(await body.findByText("No results found.")).toBeVisible();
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
    // Up from the input wraps round to the end of the list.
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    await waitFor(() =>
      expect(body.getByRole("option", { name: /carrot/i })).toHaveAttribute(
        "data-highlighted"
      )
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
    await expect(control()).toHaveValue("Banana");
    await open();
    const row = body.getByRole("option", { name: /banana/i });
    await expect(row).toHaveAttribute("aria-selected", "true");
    await expect(row).toHaveAttribute("aria-disabled", "true");
    await expect(args.onValueChange).not.toHaveBeenCalled();
  },
};
