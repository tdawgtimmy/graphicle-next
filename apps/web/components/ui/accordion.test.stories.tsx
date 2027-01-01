import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Accordion } from "@/components/ui/accordion";
import accordionMeta from "./accordion.stories";

const meta = {
  ...accordionMeta,
  title: "ui/base/Accordion",
  tags: ["!dev", "!autodocs", "!manifest"],
} satisfies Meta<typeof Accordion>;

export default meta;

type Story = StoryObj<typeof meta>;

export const OpensOneAtATime: Story = {
  name: "Keeps only one item open at a time",
  args: { multiple: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const accordions = await canvas.getAllByRole("button");
    const expandedCount = () =>
      accordions.filter(
        (trigger) => trigger.getAttribute("aria-expanded") === "true"
      ).length;

    // Open the tabs one at a time
    for (const trigger of accordions) {
      await userEvent.click(trigger);
      await waitFor(() => {
        expect(expandedCount()).toBe(1);
      });
    }

    // Close the last opened tab
    await userEvent.click(accordions[accordions.length - 1]);
    await waitFor(() => {
      expect(expandedCount()).toBe(0);
    });
  },
};

export const OpensSeveral: Story = {
  name: "Keeps several items open when multiple is set",
  args: { multiple: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const accordions = await canvas.getAllByRole("button");
    const expandedCount = () =>
      accordions.filter(
        (trigger) => trigger.getAttribute("aria-expanded") === "true"
      ).length;

    // Open all tabs one at a time
    for (let i = 0; i < accordions.length; i++) {
      await userEvent.click(accordions[i]);
      await waitFor(() => {
        expect(expandedCount()).toBe(i + 1);
      });
    }

    // Close all tabs one at a time
    for (let i = accordions.length - 1; i > 0; i--) {
      await userEvent.click(accordions[i]);
      await waitFor(() => {
        expect(expandedCount()).toBe(i);
      });
    }

    // Close the last opened tab
    await userEvent.click(accordions[0]);
    await waitFor(() => {
      expect(expandedCount()).toBe(0);
    });
  },
};
