# Web app

# Web talks to the API through a proxy, not a rewrite

`apps/web/app/api/py/[...path]/route.ts` proxies `/api/py/*` to the FastAPI service, reading `API_BASE_URL` per request.
Do **not** convert this to a `rewrites()` entry in `next.config.ts`: with `output: "standalone"`, Next resolves that config at build time and bakes the destination into the image, so the runtime variable is silently ignored.

One origin for the browser means there is no CORS configuration in this stack, and the API can stay a Render private service.
Keep it that way.

# Tests

`vitest.config.ts` has two projects.

| Project     | Runs                        | Environment               |
| ----------- | --------------------------- | ------------------------- |
| `unit`      | `**/__tests__/*.test.ts(x)` | jsdom                     |
| `storybook` | every story                 | headless Chromium browser |

The browser needs a one-time install: `npx playwright install chromium`.
`npx vitest run --project=unit` runs one project.

# shadcn Storybook stories

`components.json` lives in `apps/web`, so run shadcn commands from there.

When installing a shadcn/ui component that has a Storybook story available, install the story too from the `@lloyd` registry (https://registry.lloydrichards.dev, `base` variant) instead of hand-writing one.
The registry alias is already configured in `components.json`:

```json
"registries": {
  "@lloyd": "https://registry.lloydrichards.dev/v3/base/{name}.json"
}
```

Install stories with `npx shadcn@latest add @lloyd/<component-name>-story`.
Check the registry (or run with `--dry-run` first) to confirm a story exists, because not every shadcn component has one.
An installed story then has to meet [the story rules](../../docs/agents/stories.md).

# Storybook MCP support

When working on UI components, use the `storybook` MCP tools for component and documentation knowledge before answering or acting.

- **Never guess component properties.**
  Before using any property on a design system component, even a common-sounding one like `shadow`, check that it is documented.
- Query `list-all-documentation` for the components, then `get-documentation` for each one you use.
- Only use properties that are documented or shown in example stories.
  Otherwise, check with the user.
- Use `get-storybook-story-instructions` for current API conventions.
  Where it disagrees with [the story rules](../../docs/agents/stories.md) about what belongs in a story, the story rules win.
- Check your work with `run-story-tests`.

A story name might not match the property name, so verify properties through documentation or example stories.
