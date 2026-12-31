import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor } from "storybook/test";

import { AttributeTable } from "@/components/ui/file-upload/attribute-table";
import attributeTableMeta, {
  IndeterminateHeaderCheckbox,
} from "./attribute-table.stories";

const meta = {
  ...attributeTableMeta,
  title: "ui/file-upload/AttributeTable",
  tags: ["!dev", "!autodocs", "!manifest"],
} satisfies Meta<typeof AttributeTable>;

export default meta;

type Story = StoryObj<typeof meta>;

export const UpdatesHeaderCheckbox: Story = {
  ...IndeterminateHeaderCheckbox,
  name: "Moves the header checkbox from indeterminate to checked",
  play: async ({ canvas }) => {
    const headerCheckbox = canvas.getByRole("checkbox", {
      name: "Select all attributes",
    });

    await waitFor(() => {
      expect(headerCheckbox).toHaveAttribute("data-indeterminate");
    });

    const boxes = canvas.getAllByRole("checkbox", { name: /^Select (?!all)/ });
    for (const box of boxes) {
      if (!box.hasAttribute("data-checked")) await userEvent.click(box);
    }

    await waitFor(() => {
      expect(headerCheckbox).toHaveAttribute("data-checked");
      expect(headerCheckbox).not.toHaveAttribute("data-indeterminate");
    });
  },
};
