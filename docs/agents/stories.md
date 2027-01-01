# Stories

Stories are documentation for people.
Tests are a separate thing, even when they are written as stories.

These rules override the general Storybook MCP advice to cover every state and add interactions to stories.

## Where a check belongs

| What you have                          | Where it goes              |
| -------------------------------------- | -------------------------- |
| Pure logic or a hook                   | `__tests__/<name>.test.ts` |
| Component behavior                     | `<name>.test.stories.tsx`  |
| Something a reader would choose or try | `<name>.stories.tsx`       |

## Which docs page

| The component                                                      | Its page                                          |
| ------------------------------------------------------------------ | ------------------------------------------------- |
| is understood from its examples                                    | Generated: tag the `meta` `autodocs`              |
| needs guidance, such as when to use it or how an interaction works | Written: `<name>.mdx`, without the `autodocs` tag |

## Documentation stories

A story earns its place when a reader would choose it over its neighbors, or cannot reach that state with Controls.
If neither is true, delete it or move it to the test file.
Something that looks the same as another story belongs in prose.

- Explain each story in one place.
  On a generated page, that is a JSDoc comment on the export.
  On a written page, that is the text above its `<Canvas>`, and the export has no comment.
- Say when or why to use what the story shows.
  Do not restate the story name or its args.
- Make the first sentence stand on its own, because agents may see only the start.
- Do not use `@summary`.
  Storybook prints it on the page as text.
- Give a reason only if you know it.
  Look in `notes/decisions/` and `notes/scratchpad/learnings.md`, and ask if it is not there.
- If the reader has to interact to see the point, say what to do and what to watch for.
- Name the story for the situation, not as a test.
  "Applying a selection", not "when Apply is clicked, should commit once".
- Show one concept per story.
- Tell someone using the component what to do.
  To show how to wire it up, write the code on the page.
  A demo that only displays the value does not.
- Use a `play` function only to set up what the reader sees, such as opening a dialog.
  It never contains `expect`.
- Describe the component in the JSDoc on `meta`, and each prop in JSDoc on its type.

## Written pages

Follow this order, and leave out a section that has nothing to say.

1. Title, `<Description />`, `<Primary />`, and `<Controls />`.
2. **Usage guidelines:** when to use it, when not to, and how to use it.
3. **Examples:** an H3 per variant, a short caption, and its `<Canvas>`.
4. **Keyboard:** a table of keys.

Every exported story appears on the page.
The first export is the `<Primary />` story.

See [scented-multiselect.mdx](../../apps/web/components/ui/scented/scented-multiselect.mdx) for the model.

## Test stories

- Spread the main file's `meta`, repeat the `title`, and tag it `["!dev", "!autodocs", "!manifest"]`.
  The tags hide the file from the sidebar, the docs page, and the manifest.
- Spread a documentation story to reuse its setup.
- Test one behavior per story, and name it for that behavior: "Commits the draft once on Apply".
- Export names must differ from those in the main file.
- Query by role and label.
- Add a test story for behavior, or for a variant that must be checked for visual regressions.
  Do not add one that only repeats a documentation story.

See [accordion.test.stories.tsx](../../apps/web/components/ui/accordion.test.stories.tsx) for the file shape.

## Titles

Titles are `ui/<group>/<ComponentName>`.
Use an existing group, and ask before adding one.

## Excluding from tests

Tag a `meta` `!test` only when the headless browser cannot run it, and say why in a comment.

## Accessibility

Violations are currently reported as warnings, because existing stories have some.
Do not add new ones.
Ask before fixing one in a way that changes how something looks.

## Checking

```
npm run check-stories -w @graphicle/web   # explanations, orphaned stories, names, assertions, tags
nx test @graphicle/web                    # unit tests and every story
```

Then run the `story-review` skill, which checks what a script cannot.
