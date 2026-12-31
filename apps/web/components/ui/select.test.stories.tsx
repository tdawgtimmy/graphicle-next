import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Select } from "@/components/ui/select";
import selectMeta from "./select.stories";

const meta = {
  ...selectMeta,
  title: "ui/base/Select",
  tags: ["!dev", "!autodocs", "!manifest"],
} satisfies Meta<typeof Select>;

export default meta;

type Story = StoryObj<typeof meta>;

export const MarksSelection: Story = {
  name: "Marks the chosen option as selected",
  play: async ({ canvasElement, step }) => {
    const canvasBody = within(canvasElement.ownerDocument.body);
    const select = await canvasBody.findByRole("combobox");

    await step("open and select item", async () => {
      await userEvent.click(select);
      await userEvent.click(
        await canvasBody.findByRole("option", { name: /banana/i })
      );
      await waitFor(() => {
        expect(select).toHaveTextContent(/banana/i);
      });
    });

    await step("verify the selected option", async () => {
      await userEvent.click(select);
      const options = await canvasBody.findAllByRole("option");
      const selectedOption = options.find(
        (option) =>
          option.getAttribute("aria-selected") === "true" &&
          /banana/i.test(option.textContent ?? "")
      );
      expect(selectedOption).toBeDefined();
    });
  },
};
