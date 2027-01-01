import type { StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import sliderMeta, { SingleThumb } from "./scented-slider.stories";

const meta = {
  ...sliderMeta,
  title: "ui/scented/ScentedSlider",
  tags: ["!dev", "!autodocs", "!manifest"],
};

export default meta;

type Story = StoryObj<typeof sliderMeta>;

export const OneThumbForANumber: Story = {
  ...SingleThumb,
  name: "Draws one named thumb for a numeric value",
  play: async ({ canvas }) => {
    const thumbs = canvas.getAllByRole("slider");
    await expect(thumbs).toHaveLength(1);
    await expect(thumbs[0]).toHaveAccessibleName("Score");
  },
};
