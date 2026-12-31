import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn, userEvent } from "storybook/test";

import { FileSelectionItem } from "@/components/ui/file-upload/file-selection-item";

/**
 * One file in an upload list. Shows its status, and takes `onCancel/onDelete`
 * to render an action button.
 */
const meta: Meta<typeof FileSelectionItem> = {
  title: "ui/file-upload/FileSelectionItem",
  component: FileSelectionItem,
  tags: ["autodocs"],
  argTypes: {
    status: {
      control: "select",
      options: ["loading", "success", "error"],
    },
    filename: {
      control: "text",
    },
    fileType: {
      control: "text",
    },
    rowCount: {
      control: "number",
      if: { arg: "status", eq: "success" },
    },
    selected: {
      control: "boolean",
      description: "Persistent active/selected look. No effect while loading.",
      if: { arg: "status", neq: "loading" },
    },
  },
  args: {
    filename: "Filename.ext",
    status: "loading",
    fileType: "Primary",
    rowCount: 23000,
    selected: false,
    onCancel: fn(),
    onDelete: fn(),
    onSelect: fn(),
  },
  render: (args) => (
    <div className="w-[280px]">
      <FileSelectionItem {...args} />
    </div>
  ),
  parameters: {
    layout: "centered",
  },
} satisfies Meta<typeof FileSelectionItem>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * A file that is being processed. Can be canceled, but not selected.
 */
export const Loading: Story = {};

/**
 * A file that finished processing successfully. Shows a row count,
 * abbreviated above 999 (e.g. "23K rows"). Hovering the row reveals the delete
 * button.
 */
export const Success: Story = {
  args: {
    status: "success",
  },
};

/**
 * A file that failed to process. Can be deleted.
 */
export const Error: Story = {
  args: {
    status: "error",
  },
};

/**
 * A row that has been selected. Can be deleted.
 */
export const Selected: Story = {
  args: {
    status: "success",
    selected: true,
  },
};

/**
 * Long filenames truncate and the action button floats over the text.
 */
export const LongFilename: Story = {
  args: {
    status: "success",
    filename: "quarterly-revenue-report-final-v3-reviewed-by-finance.xlsx",
  },
};

/**
 * The component is keyboard accessible. Tabbing to a success/error row reveals
 * the delete button, but the item and button are separate stops. A second Tab
 * reaches and activates the button.
 */
export const KeyboardAccessibility: Story = {
  args: {
    status: "success",
  },
  play: async () => {
    await userEvent.tab();
  },
};

/**
 * Without `onDelete` or `onCancel` callbacks, no action button renders.
 */
export const NoActionHandler: Story = {
  args: {
    status: "success",
    onDelete: undefined,
  },
};
