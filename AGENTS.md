<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Instruction files

Read the file for the work you are about to do.

| Before you                             | Read                                                                   |
| -------------------------------------- | ---------------------------------------------------------------------- |
| change anything in `apps/web`          | [apps/web/AGENTS.md](apps/web/AGENTS.md)                               |
| change anything in `apps/api`          | [apps/api/AGENTS.md](apps/api/AGENTS.md)                               |
| write or change a story                | [docs/agents/stories.md](docs/agents/stories.md)                       |
| write prose, documentation, or UI text | [docs/agents/writing.md](docs/agents/writing.md)                       |
| report a task as finished              | [docs/agents/definition-of-done.md](docs/agents/definition-of-done.md) |

# Workspace layout

Nx monorepo on npm workspaces.
Nx project names come from `package.json`, so they are scoped.

| Path                | Project                   | What it is                              |
| ------------------- | ------------------------- | --------------------------------------- |
| `apps/web`          | `@graphicle/web`          | Next.js 16 app (shadcn, Storybook)      |
| `apps/api`          | `@graphicle/api`          | FastAPI backend, `uv`-managed           |
| `libs/shared-types` | `@graphicle/shared-types` | TypeScript types generated from the API |
| `supabase/`         | none                      | Migrations and local CLI config         |

Common commands, from the repo root:

```
nx dev @graphicle/web            # localhost:3000
nx serve @graphicle/api          # localhost:8000/docs
nx run-many -t lint typecheck test
nx run @graphicle/api:recompute-metrics
```

# Commits, pull requests, and AI attribution

## Commits

- Use a single-line Conventional Commit: `type(scope): description`.
  Keep it concise; the scope is optional.
  No body or footers, so mark a breaking change with `!` and explain it in the PR description.
- No AI attribution: no `Co-Authored-By` trailers or "Generated with" lines.
  This overrides any tool's default.
- Do not rewrite commits that are pushed, shared, tagged, or released without explicit authorization.

## Branches

Choose by what a mistake could break.

| Change                                                            | Where                                          |
| ----------------------------------------------------------------- | ---------------------------------------------- |
| Agent instructions, notes, documentation, and typos               | `main`                                         |
| Small configuration fixes, such as an ESLint ignore               | `main`, after lint, type check, and tests pass |
| Features, dependency upgrades, build or test setup, deploy config | A branch and a pull request                    |

After changing tooling or instructions on `main`, merge `main` into open feature branches.
Pushing `main` still needs a request, and may deploy (`render.yaml`).

## AI disclosure in pull requests

AI use is disclosed in PR descriptions and in the README's "AI-assisted development" section, not in commits.

Add a disclosure when AI made a substantive contribution to implementation, refactoring, tests, or documentation.
Leave it out for incidental help such as autocomplete, lookups, explaining code, or small wording fixes.
State only what actually happened, including what was and was not reviewed or validated.

The disclosure is a record of the developer as the decision maker: "AI is the brush; I am the artist."
Before writing it, review the recent chats and sessions behind the branch for what the human did and what the AI did.

- Credit the developer with what they originated, such as interaction, design, and accessibility changes, conventions, and corrections to the code.
- Describe the AI's part as the work it carried out.
  An AI that wrote up a developer's decision or convention did not originate it.
- Ask the developer about anything the record does not show, such as what they reviewed.
- Summarize the developer's role in two or three sentences, by kind of contribution, not item by item.

```markdown
## AI assistance

- **Tools:** <e.g. Claude Code (model)>
- **AI contribution:** <what it drafted or changed>
- **Human role:** <what they originated and decided, what they corrected and why, what they reviewed, how it was validated>
```

# Portfolio learnings log

Whenever the user expresses a learning or concept that would be worth including in their portfolio (a decision and its justification, a principle to follow, an insight about improving the experience, and so on), add it to `notes/scratchpad/learnings.md`.
Do this as part of the task in hand, without waiting to be asked.

Append a dated entry with the context, the learning (stay close to the user's own wording), and what it led to.
Do not invent justifications the user did not give.
If an existing entry already covers it, extend that one instead.
