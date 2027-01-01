import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Combobox } from "@/components/ui/combobox";
import comboboxMeta from "./combobox.stories";

const meta = {
  ...comboboxMeta,
  title: "ui/base/Combobox",
  tags: ["!dev", "!autodocs", "!manifest"],
} satisfies Meta<typeof Combobox>;

export default meta;

type Story = StoryObj<typeof meta>;

export const FiltersOnTyping: Story = {
  name: "Filters options while typing",
  play: async ({ canvasElement, step }) => {
    const canvasBody = within(canvasElement.ownerDocument.body);
    const combobox = await canvasBody.findByRole("combobox");

    await step("open and type a query", async () => {
      await userEvent.click(combobox);
      await userEvent.type(combobox, "ban");
      await waitFor(async () => {
        const options = await canvasBody.findAllByRole("option");
        expect(options).toHaveLength(1);
        expect(options[0]).toHaveTextContent(/banana/i);
      });
    });
  },
};

export const MarksSelection: Story = {
  name: "Marks the chosen option as selected",
  play: async ({ canvasElement, step }) => {
    const canvasBody = within(canvasElement.ownerDocument.body);
    const combobox = await canvasBody.findByRole("combobox");

    await step("open and select item", async () => {
      await userEvent.click(combobox);
      await userEvent.click(
        await canvasBody.findByRole("option", { name: /banana/i })
      );
      await waitFor(() => {
        expect(combobox).toHaveValue("Banana");
      });
    });

    await step("verify the selected option", async () => {
      await userEvent.click(combobox);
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
