import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { NodesStep } from "@/components/import-wizard/nodes-step";
import nodesStepMeta, {
  Empty,
  AllFilesValid,
  MixedStatusesWithError,
  ConfirmDiscardDialogOpen,
} from "./nodes-step.stories";

const meta = {
  ...nodesStepMeta,
  title: "ui/import-wizard/NodesStep",
  tags: ["!dev", "!autodocs", "!manifest"],
} satisfies Meta<typeof NodesStep>;

export default meta;

type Story = StoryObj<typeof meta>;

export const DisablesNavigationWhenEmpty: Story = {
  ...Empty,
  name: "Disables Back and Next with no files",
  play: async ({ canvas }) => {
    expect(canvas.queryByText("Validate")).not.toBeInTheDocument();
    expect(canvas.getByRole("button", { name: "Back" })).toBeDisabled();
    expect(canvas.getByRole("button", { name: "Next" })).toBeDisabled();
  },
};

export const ShowsSelectedFile: Story = {
  ...AllFilesValid,
  name: "Shows the attributes of the selected file",
  play: async ({ canvas }) => {
    expect(canvas.getByText("No file selected")).toBeVisible();
    expect(canvas.getByRole("button", { name: "Back" })).toBeEnabled();
    expect(canvas.getByRole("button", { name: "Next" })).toBeEnabled();

    await userEvent.click(canvas.getByText("hospitals.csv"));
    await waitFor(() =>
      expect(canvas.getByLabelText("Entity Label")).toHaveValue("Hospital")
    );
  },
};

export const ShowsFileError: Story = {
  ...MixedStatusesWithError,
  name: "Shows the error of a failed file",
  play: async ({ canvas }) => {
    expect(canvas.getByLabelText("Entity Label")).toHaveValue("Physician");
    expect(canvas.getByRole("button", { name: "Next" })).toBeEnabled();

    await userEvent.click(canvas.getByText("hospitals.csv"));
    await waitFor(() => {
      expect(
        canvas.getByText("Could not parse this file.", { exact: false })
      ).toBeVisible();
    });
  },
};

export const ConfirmsBeforeDiscarding: Story = {
  ...ConfirmDiscardDialogOpen,
  name: "Asks before discarding failed files",
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Next" }));

    // The dialog renders through a portal into `document.body`, outside
    // `canvasElement` — query it via `screen` rather than `canvas`.
    await waitFor(() => {
      expect(
        screen.getByText("Are you sure you want to continue?")
      ).toBeVisible();
    });
    expect(
      screen.getByText("All files with errors will be discarded.")
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Discard and continue" })
    ).toBeVisible();
  },
};
