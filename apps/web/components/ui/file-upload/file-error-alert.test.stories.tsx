import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor } from "storybook/test";

import { FileErrorAlert } from "@/components/ui/file-upload/file-error-alert";
import fileErrorAlertMeta, { WithDetails } from "./file-error-alert.stories";

const meta = {
  ...fileErrorAlertMeta,
  title: "ui/file-upload/FileErrorAlert",
  tags: ["!dev", "!autodocs", "!manifest"],
} satisfies Meta<typeof FileErrorAlert>;

export default meta;

type Story = StoryObj<typeof meta>;

export const TogglesDetails: Story = {
  ...WithDetails,
  name: "Expands and collapses the details",
  play: async ({ canvas }) => {
    const trigger = canvas.getByRole("button", { name: "Details" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(trigger);

    await waitFor(() => {
      expect(trigger).toHaveAttribute("aria-expanded", "true");
    });
    expect(
      canvas.getByText((text) => text.includes("customer_id"))
    ).toBeVisible();

    await userEvent.click(trigger);

    await waitFor(() => {
      expect(trigger).toHaveAttribute("aria-expanded", "false");
    });
  },
};
