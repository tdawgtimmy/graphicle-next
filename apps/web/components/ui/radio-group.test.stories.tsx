import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent } from "storybook/test";

import { RadioGroup } from "@/components/ui/radio-group";
import radioGroupMeta from "./radio-group.stories";

const meta = {
  ...radioGroupMeta,
  id: "ui-base-radiogroup",
  title: "ui/RadioGroup",
  tags: ["!dev", "!autodocs", "!manifest"],
} satisfies Meta<typeof RadioGroup>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ChecksOneAtATime: Story = {
  name: "Checks one radio button at a time",
  play: async ({ canvas }) => {
    const radios = await canvas.findAllByRole("radio");
    await userEvent.click(radios[0]);
    await expect(radios[0]).toBeChecked();
    await expect(radios[1]).not.toBeChecked();
  },
};
