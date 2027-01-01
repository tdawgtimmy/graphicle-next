import type { StorybookConfig } from "@storybook/nextjs-vite";
import remarkGfm from "remark-gfm";

/**
 * Spikes stay out of the published Storybook. They are working references for
 * unstarted work, not part of the component library, and `build-storybook` sets
 * this flag. Local `storybook dev` still shows them.
 */
const EXCLUDED_WHEN_PUBLISHED = ["gpu-layout"];

const storyGlob =
  process.env.STORYBOOK_PUBLISH === "1"
    ? `../components/**/!(${EXCLUDED_WHEN_PUBLISHED.join("|")}).stories.@(js|jsx|mjs|ts|tsx)`
    : "../components/**/*.stories.@(js|jsx|mjs|ts|tsx)";

const config: StorybookConfig = {
  stories: ["../components/**/*.mdx", storyGlob],
  addons: [
    "@chromatic-com/storybook",
    "@storybook/addon-a11y",
    {
      name: "@storybook/addon-docs",
      // MDX has no tables without GitHub Flavored Markdown.
      options: {
        mdxPluginOptions: {
          mdxCompileOptions: { remarkPlugins: [remarkGfm] },
        },
      },
    },
    "@storybook/addon-mcp",
    "@storybook/addon-themes",
    "@storybook/addon-vitest",
  ],
  framework: "@storybook/nextjs-vite",
  staticDirs: ["../public"],
  typescript: {
    // The default reader loses props that are inherited from another file, such
    // as the ones the scented filters share. This one asks TypeScript.
    reactDocgen: "react-docgen-typescript",
    reactDocgenTypescriptOptions: {
      shouldExtractLiteralValuesFromEnum: true,
      shouldRemoveUndefinedFromOptional: true,
      // Leaves out the hundreds of attributes inherited from React and Base UI,
      // except the few that our components' docs rely on.
      propFilter: (prop) =>
        !prop.parent?.fileName.includes("node_modules") ||
        ["aria-label", "children", "min", "onError", "orientation"].includes(
          prop.name
        ),
    },
  },
};
export default config;
