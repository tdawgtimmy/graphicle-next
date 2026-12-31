---
name: story-review
description: Review Storybook stories and docs pages as a first-time reader. Use after writing or changing stories, and when asked whether stories are useful to people.
---

# Story review

Read `docs/agents/stories.md` and `docs/agents/writing.md`.

1. Run `npm run check-stories -w @graphicle/web` and fix what it reports for the files under review.
2. Read each docs page top to bottom as someone who has never seen the component and has not read its source.
3. For each story, answer these questions:
   - Can I tell why this story exists from its text alone?
   - Would I choose it over the story next to it?
   - Does the text say what to do and what to watch for, if interaction is the point?
   - Is every reason given traceable to the code, `notes/`, or the user?
   - Is it really a test?
4. Report each story that fails, with the file, the question, and the proposed change.
   Ask about missing reasons instead of inventing them.
