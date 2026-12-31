# Definition of done

Work through the sections that apply to your change.
Report any line you could not check.
"Command" lines are verified by running something, "Agent" lines by your own inspection, and "Human" lines only by a person.

## Every change

| Requirement                                                   | Checked by                                    |
| ------------------------------------------------------------- | --------------------------------------------- |
| Lint, type check, and tests pass, with no new warnings        | Command: `nx run-many -t lint typecheck test` |
| Code is formatted                                             | Command: `npx prettier --check <files>`       |
| Prose follows [writing.md](writing.md)                        | Agent                                         |
| Instruction files are updated if conventions or tooling moved | Agent                                         |

## Components

| Requirement                                       | Checked by                                                                           |
| ------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Stories follow [stories.md](stories.md)           | Command: `npm run check-stories -w @graphicle/web`, then Agent: `story-review` skill |
| Behavior is covered by test stories or unit tests | Agent                                                                                |
| Works in light and dark themes                    | Agent                                                                                |
| New and changed stories have been looked at       | Human                                                                                |

## Accessibility (WCAG 2.2 AA)

Right-to-left, print, and forced colors are out of scope.

| Requirement                                                            | Checked by                                              |
| ---------------------------------------------------------------------- | ------------------------------------------------------- |
| No new axe violations                                                  | Command: `nx test @graphicle/web`, reading its warnings |
| Everything works by keyboard, with a visible focus indicator           | Agent, with test stories                                |
| Color is not the only way information is conveyed                      | Agent                                                   |
| Animation, including canvas transitions, respects reduced motion       | Agent                                                   |
| Information shown on the canvas is also available without seeing it    | Agent                                                   |
| Content survives 200% zoom, large text, and the WCAG 1.4.12 spacing    | Human                                                   |
| Names, roles, states, and changes are announced by VoiceOver in Safari | Human                                                   |

## API

| Requirement                                             | Checked by                                              |
| ------------------------------------------------------- | ------------------------------------------------------- |
| Shared types are regenerated and committed              | Command: `nx run @graphicle/shared-types:check-current` |
| New filters and sorts are covered in the compiler tests | Command: `nx test @graphicle/api`                       |
