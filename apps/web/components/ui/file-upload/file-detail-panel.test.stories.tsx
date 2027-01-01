import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { FileDetailPanel } from "@/components/ui/file-upload/file-detail-panel";
import fileDetailPanelMeta, {
  PrimaryExample,
  NoLoadedFile,
  ValidFile,
  ParseErrorWithExpandableDetails,
} from "./file-detail-panel.stories";

const meta = {
  ...fileDetailPanelMeta,
  title: "ui/file-upload/FileDetailPanel",
  tags: ["!dev", "!autodocs", "!manifest"],
} satisfies Meta<typeof FileDetailPanel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const SwitchesBetweenFiles: Story = {
  ...PrimaryExample,
  name: "Switches the detail pane with the selected file",
  play: async ({ canvas }) => {
    const checkbox = canvas.getByRole("checkbox", {
      name: "Select customer_id",
    });
    await userEvent.click(checkbox);
    await waitFor(() => expect(checkbox).toHaveAttribute("data-checked"));

    const labelInput = canvas.getByLabelText("Entity Label");
    await userEvent.clear(labelInput);
    await userEvent.type(labelInput, "Customer Record");
    await waitFor(() => expect(labelInput).toHaveValue("Customer Record"));

    await userEvent.click(canvas.getByText("orders.csv"));
    await waitFor(() => {
      expect(
        canvas.getByText("Could not parse this file.", { exact: false })
      ).toBeVisible();
    });

    await userEvent.click(canvas.getByText("customers.csv"));
    await waitFor(() =>
      expect(canvas.getByLabelText("Entity Label")).toBeVisible()
    );
  },
};

export const EditsAttributes: Story = {
  ...ValidFile,
  name: "Keeps attribute and label edits",
  play: async ({ canvas }) => {
    const checkbox = canvas.getByRole("checkbox", {
      name: "Select customer_id",
    });
    await userEvent.click(checkbox);
    await waitFor(() => expect(checkbox).toHaveAttribute("data-checked"));

    const labelInput = canvas.getByLabelText("Entity Label");
    await userEvent.clear(labelInput);
    await userEvent.type(labelInput, "Customer Record");
    await waitFor(() => expect(labelInput).toHaveValue("Customer Record"));
  },
};

export const ExpandsErrorDetails: Story = {
  ...ParseErrorWithExpandableDetails,
  name: "Expands the parse error details",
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
  },
};

export const MovesBetweenFilesByKeyboard: Story = {
  ...PrimaryExample,
  name: "Moves between files with Up and Down",
  play: async ({ canvas }) => {
    const list = within(canvas.getByRole("list", { name: "Files" }));
    const files = list.getAllByRole("listitem");
    const stop = (index: number) =>
      within(files[index]).getByRole("button", { name: /^\w+\.csv/ });

    stop(0).focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(stop(0)).toHaveFocus();

    await userEvent.keyboard("{ArrowDown}");
    expect(stop(1)).toHaveFocus();

    // Tab still reaches Delete, and Down leaves it for the next file.
    await userEvent.tab();
    expect(
      within(files[1]).getByRole("button", { name: /^Delete/ })
    ).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    expect(stop(0)).toHaveFocus();
  },
};

export const MovesBetweenLoadingFiles: Story = {
  ...NoLoadedFile,
  name: "Moves between the Cancel buttons of loading files",
  play: async ({ canvas }) => {
    const [first, second] = canvas.getAllByRole("button", { name: /^Cancel/ });
    first.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(second).toHaveFocus();
  },
};
