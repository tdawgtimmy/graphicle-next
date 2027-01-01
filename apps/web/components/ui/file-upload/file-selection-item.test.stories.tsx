import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor } from "storybook/test";

import { FileSelectionItem } from "@/components/ui/file-upload/file-selection-item";
import fileSelectionItemMeta, {
  KeyboardAccessibility,
  Loading,
  Selected,
  Success,
} from "./file-selection-item.stories";

const meta = {
  ...fileSelectionItemMeta,
  title: "ui/file-upload/FileSelectionItem",
  tags: ["!dev", "!autodocs", "!manifest"],
} satisfies Meta<typeof FileSelectionItem>;

export default meta;

type Story = StoryObj<typeof meta>;

export const IgnoresReselection: Story = {
  ...Selected,
  name: "Does not select an already selected file again",
  play: async ({ args, canvasElement }) => {
    const item = canvasElement.querySelector<HTMLElement>("[data-status]")!;

    expect(item).toHaveClass("cursor-default");

    await userEvent.click(item);
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
};

export const ClicksAcrossTheRow: Story = {
  ...Success,
  name: "Takes clicks across the whole row, except on delete",
  play: async ({ canvas, canvasElement }) => {
    const item = canvasElement.querySelector<HTMLElement>("[data-status]")!;
    const select = canvas.getByRole("button", { name: /^filename/i });
    const remove = canvas.getByRole("button", { name: /delete/i });
    const topmostAt = (x: number, y: number) =>
      canvasElement.ownerDocument.elementFromPoint(x, y);

    const row = item.getBoundingClientRect();
    await expect(select.contains(topmostAt(row.left + 4, row.top + 4))).toBe(
      true
    );
    const { x, y, width, height } = remove.getBoundingClientRect();
    await expect(
      remove.contains(topmostAt(x + width / 2, y + height / 2))
    ).toBe(true);
  },
};

export const DeletesWithoutSelecting: Story = {
  ...Success,
  name: "Deletes without selecting the row",
  play: async ({ args, canvas }) => {
    const button = canvas.getByRole("button", { name: /delete/i });

    await userEvent.click(button);
    await expect(args.onDelete).toHaveBeenCalledTimes(1);
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
};

export const DeletesByKeyboard: Story = {
  ...KeyboardAccessibility,
  name: "Reaches delete with a second Tab",
  play: async ({ args, canvas }) => {
    const item = canvas.getByRole("button", { name: /^filename/i });
    const button = canvas.getByRole("button", { name: /delete/i });

    await userEvent.tab();
    await waitFor(() => {
      expect(item).toHaveFocus();
      expect(button).toBeVisible();
    });
    expect(button).not.toHaveFocus();

    await userEvent.tab();
    await waitFor(() => expect(button).toHaveFocus());

    await userEvent.keyboard("{Enter}");
    await expect(args.onDelete).toHaveBeenCalledTimes(1);
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
};

export const CancelsByKeyboard: Story = {
  ...Loading,
  name: "Cancels a loading file from the keyboard",
  play: async ({ args, canvas }) => {
    const button = canvas.getByRole("button", { name: /cancel/i });

    await userEvent.tab();

    await waitFor(() => {
      expect(button).toHaveFocus();
      expect(button).toBeVisible();
    });

    await userEvent.keyboard(" ");
    await expect(args.onCancel).toHaveBeenCalledTimes(1);
  },
};
