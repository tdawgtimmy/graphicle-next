import type { Preview } from "@storybook/nextjs-vite";
import { withThemeByClassName } from "@storybook/addon-themes";

import "../app/globals.css";
import "./fonts.css";

const preview: Preview = {
  decorators: [
    withThemeByClassName({
      themes: { light: "", dark: "dark" },
      defaultTheme: "light",
    }),
    (Story) => (
      <div className="font-sans antialiased">
        <Story />
      </div>
    ),
  ],
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },

    a11y: {
      // The target is WCAG 2.2 AA. axe leaves the one 2.2 rule it has off by
      // default, so it is switched on here.
      config: { rules: [{ id: "target-size", enabled: true }] },
      // "todo" reports violations without failing the run. Change it to "error"
      // once the known violations in existing stories are fixed.
      test: "todo",
    },
  },
};

export default preview;
