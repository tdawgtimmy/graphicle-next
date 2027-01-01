import type { StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor } from "storybook/test";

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

export const RingsTheFocusedThumb: Story = {
  ...SingleThumb,
  name: "Draws a ring around the focused thumb",
  play: async ({ canvas, canvasElement }) => {
    const thumb = canvasElement.querySelector('[data-slot="slider-thumb"]')!;
    await userEvent.tab();
    await expect(canvas.getByRole("slider")).toHaveFocus();
    // A 2px spread, once the transition has run.
    await waitFor(() =>
      expect(getComputedStyle(thumb).boxShadow).toContain("0px 0px 0px 2px")
    );
  },
};
