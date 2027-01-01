import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fireEvent, userEvent, waitFor } from "storybook/test";

import { FileDrop } from "@/components/ui/file-upload/file-drop";
import fileDropMeta, { DragActive, Focused } from "./file-drop.stories";

const meta = {
  ...fileDropMeta,
  title: "ui/file-upload/FileDrop",
  tags: ["!dev", "!autodocs", "!manifest"],
} satisfies Meta<typeof FileDrop>;

export default meta;

type Story = StoryObj<typeof meta>;

export const HighlightsOnDrag: Story = {
  ...DragActive,
  name: "Highlights while a file is dragged over it",
  play: async ({ canvas }) => {
    const dropzone = (
      await canvas.findByText("Click to upload or drag and drop")
    ).closest("label") as HTMLElement;

    await fireEvent.dragEnter(dropzone);

    await waitFor(() => {
      expect(dropzone).toHaveAttribute("data-state", "active");
    });
  },
};

export const TakesFocus: Story = {
  ...Focused,
  name: "Takes focus from the Tab key",
  play: async ({ canvas }) => {
    const input = canvas.getByLabelText(/click to upload/i);

    await userEvent.tab();

    await waitFor(() => {
      expect(input).toHaveFocus();
    });
  },
};

export const AcceptsValidFile: Story = {
  name: "Accepts a supported file",
  play: async ({ args, canvas }) => {
    const input = canvas.getByLabelText(/click to upload/i);
    const file = new File(["a,b,c"], "data.csv", { type: "text/csv" });

    await userEvent.upload(input, file);

    await waitFor(() => {
      expect(args.onFilesAccepted).toHaveBeenCalledWith([file]);
    });
    expect(args.onFilesRejected).not.toHaveBeenCalled();
  },
};

export const RejectsDisallowedType: Story = {
  name: "Rejects a disallowed file type",
  play: async ({ args, canvas }) => {
    const input = canvas.getByLabelText(/click to upload/i);
    const file = new File(["binary"], "report.pdf", {
      type: "application/pdf",
    });

    await userEvent.upload(input, file);

    await waitFor(() => {
      expect(args.onFilesRejected).toHaveBeenCalledWith([
        { file, reason: "type" },
      ]);
    });
    expect(args.onFilesAccepted).not.toHaveBeenCalled();
  },
};

export const RejectsOversizedFile: Story = {
  name: "Rejects a file over the size limit",
  args: { maxSize: 10 },
  play: async ({ args, canvas }) => {
    const input = canvas.getByLabelText(/click to upload/i);
    const file = new File(["this content is well over ten bytes"], "big.csv", {
      type: "text/csv",
    });

    await userEvent.upload(input, file);

    await waitFor(() => {
      expect(args.onFilesRejected).toHaveBeenCalledWith([
        { file, reason: "size" },
      ]);
    });
    expect(args.onFilesAccepted).not.toHaveBeenCalled();
  },
};
