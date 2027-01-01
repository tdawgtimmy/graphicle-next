import * as React from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { FileDetailPanel } from "@/components/ui/file-upload/file-detail-panel";
import type { UploadFile } from "@/components/ui/file-upload/types";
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

/** Removes files for real, which the documentation stories don't. */
function RemovableFiles() {
  const [files, setFiles] = React.useState<UploadFile[]>([
    { id: "1", filename: "customers.csv", status: "success", rowCount: 10 },
    { id: "2", filename: "orders.csv", status: "success", rowCount: 20 },
    { id: "3", filename: "regions.csv", status: "success", rowCount: 30 },
    { id: "4", filename: "products.csv", status: "loading" },
  ]);
  const remove = (id: string) =>
    setFiles((current) => current.filter((file) => file.id !== id));

  return (
    <div className="h-140 w-full">
      <FileDetailPanel
        files={files}
        selectedFileId="3"
        onSelectFile={() => {}}
        onCancelFile={remove}
        onDeleteFile={remove}
      />
    </div>
  );
}

export const KeepsFocusAfterRemoval: Story = {
  args: { files: [] },
  render: () => <RemovableFiles />,
  name: "Keeps focus in the list as files are removed",
  play: async ({ canvas }) => {
    const list = canvas.getByRole("list", { name: "Files" });
    const button = (name: RegExp) => within(list).getByRole("button", { name });
    const press = async (element: HTMLElement) => {
      element.focus();
      await userEvent.keyboard("{Enter}");
    };

    await press(button(/^Delete orders/));
    await waitFor(() => expect(button(/^regions/)).toHaveFocus());

    // The Delete in the detail heading, for the selected file.
    await press(canvas.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(button(/^Cancel/)).toHaveFocus());

    await press(button(/^Cancel/));
    await waitFor(() => expect(button(/^customers/)).toHaveFocus());

    await press(button(/^Delete customers/));
    await waitFor(() => expect(list).toHaveFocus());
  },
};
