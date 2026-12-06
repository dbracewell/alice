---
name: story-workflow
description: ALICE's Agile story workflow and the hard gate before implementation. Use before starting any feature, fix or code change, when asked to work on an issue or story, draft a user story, create a branch, commit, open or update a pull request, or report a story as complete. Checks that the GitHub issue is accepted before any implementation.
---

# Story workflow

This is the process in AGENTS.md §4–§5, as steps to follow. It's a gate, not advice.

## 0. Gate: is the story accepted?

Before writing **any** implementation code:

```sh
gh issue view <n> --json number,title,labels,state
```

- **Proceed** only if the issue is open and has the `status: accepted` or `status: in-progress` label.
- Otherwise **stop**. Tell the human the story isn't accepted and offer to refine it. Don't start "just the easy part".
- You may set `status: accepted` **only** when the human explicitly accepts the story in the conversation and asks you to record it. Then add a comment to the issue saying who accepted it and when.

Allowed without acceptance: drafting or refining stories, answering questions, research, and spikes on `spike/<slug>` branches that are never merged into `main`.

## 1. Drafting a story

Create a GitHub issue with the labels `story` and `status: draft`, using this body:

```
As a <role>, I want <capability>, so that <benefit>.

Acceptance criteria:
- [ ] AC1: Given …, when …, then …

Out of scope: …
Notes / risks: …
```

Each acceptance criterion must be testable by an automated test. Optionally mirror the story in `docs/stories/NNNN-slug.md`; the issue's label is the authoritative status.

## 2. Starting work

```sh
git switch main && git pull --ff-only
git switch -c story/<n>-<short-slug>        # fix/<n>-<slug> for bugs
gh issue edit <n> --remove-label "status: accepted" --add-label "status: in-progress"
```

## 3. While working

- Stay in scope. Record follow-ups as new draft stories, not extra commits.
- Write tests with the code, and prefix each test title with its AC ID (see `electron-testing`).
- Use small Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `refactor:`, `chore:`, `ci:`).
- Record significant decisions as ADRs in `docs/adr/`.
- If the acceptance criteria turn out to be wrong or incomplete, **stop**. Comment on the issue with the proposed change and wait for the human to re-accept it.
- Before pushing, run the lint and test commands from AGENTS.md §7 and make sure they pass locally.

## 4. Opening the PR

```sh
git push -u origin HEAD
gh pr create --title "<type>: <summary> (#<n>)" --body-file <file>
gh issue edit <n> --remove-label "status: in-progress" --add-label "status: in-review"
```

The PR body must contain:

```
Closes #<n>

## Summary
<what changed and why>

## Acceptance criteria → tests
| AC | Test(s) |
|----|---------|
| AC1 | path/to/file.test.ts: "AC1: …" |

## Manual verification
<steps, screenshots for UI>

## Platform impact
macOS: … / Linux: … / Windows: …
```

Every acceptance criterion needs a row. If a criterion is verified by human review only (for example "the human approves"), write that in the row.

## 5. Definition of Done (only the human closes)

A story is done when **all three** hold:

1. Fully tested: every acceptance criterion is covered by automated tests.
2. All tests pass: CI is green on every required job and platform.
3. The human approves the PR.

Report status honestly, including which checks are still pending or failing.

## Never

- Approve, merge, or close PRs or issues, or set `status: done`.
- Push to `main`, force-push after review has started, or rewrite `main` history.
- Delete, skip or weaken tests to make CI pass. A skip needs a reason and a linked issue.
- Change CI, branch protection, signing, release settings or AGENTS.md unless the story is about that.
