import type { StorybookConfig } from "@storybook/nextjs-vite";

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
    "@storybook/addon-docs",
    "@storybook/addon-mcp",
    "@storybook/addon-themes",
    "@storybook/addon-vitest",
  ],
  framework: "@storybook/nextjs-vite",
  staticDirs: ["../public"],
};
export default config;
