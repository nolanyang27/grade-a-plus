---
description: Add one unit of a course, end to end
---
Add this unit: $ARGUMENTS

Do all of it without asking questions. Follow `CONTENT_GUIDE.md`.

1. `git checkout main && git pull`, then branch `course/<course-id>-<unit-id>`.
2. Read everything in `resources/<course-id>/<unit-id>/`. If it's empty, say so in the pull request and use the
   CED and reputable sources.
3. Draft the files under `content/courses/<course-id>/units/<unit-id>/`. Add the unit's id to
   `units` in `course.yaml`. Touch nothing else.
4. Check pass 1 yourself, claim by claim, against the cited sources. Record it.
5. Check pass 2 in a **fresh subagent** that hasn't seen the draft being written. It re-verifies every claim and
   solves every question before looking at the key. Record it.
6. Check pass 3 in **another fresh subagent** told to find errors, not confirm them. Record it.
7. Remove any claim the passes disagree on or no source confirms. List removals in the pull request.
8. Set `status: verified`, run `pnpm content:check`, open the pull request, and merge once CI passes.
9. Open the live unit and confirm it loads.

Never commit `resources/`, never paste teacher material word for word, never invent a source.
