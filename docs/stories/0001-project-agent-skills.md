# Story 0001: Project agent skills for Electron development

- **Status:** see [issue #1](https://github.com/dbracewell/alice/issues/1) (authoritative). Accepted by the project owner on 2026-12-05.
- **Type:** Enablement / developer experience
- **Related:** [ADR 0001](../adr/0001-build-and-packaging-toolchain.md), AGENTS.md §4 and §8

## Story

As **the ALICE developer working with AI coding agents**, I want **project-local agent skills that encode our Electron toolchain, security rules, testing approach, and story workflow**, so that **every agent builds ALICE the same, secure way and follows our Definition of Done without my having to repeat the rules in each prompt**.

## Acceptance criteria

- [ ] **AC1: Skills exist.** Given the repo, when I list `.claude/skills/`, then it contains these skill folders, each with a `SKILL.md`:
  - `electron-security`: the hardening checklist (`contextIsolation`, `sandbox`, `nodeIntegration: false`), a minimal typed `contextBridge` API, the IPC validation pattern (validate the sender and every argument), CSP, navigation and `window.open` handling, safe `shell.openExternal`, and `@electron/fuses`.
  - `electron-testing`: Vitest for unit tests, Playwright E2E with Electron's `_electron` launcher, `FakeVmProvider` usage, and rules for deterministic tests. Points to the AGENTS.md §7 testing expectations.
  - `electron-packaging`: electron-vite + electron-builder per ADR 0001: targets per OS, signing and notarization, bundling and signing the Swift helper with the virtualization entitlement, and `electron-updater` with GitHub Releases. Includes a step for the human to sign off on releases.
  - `story-workflow`: before any implementation, check that the GitHub issue has `status: accepted` and stop if it doesn't. Covers branch naming, the PR checklist mapping each acceptance criterion to its tests, and that agents never approve, merge, or close.
- [ ] **AC2: Valid format.** Given any skill, when the validator runs, then it passes:
  - the frontmatter has `name` and `description`;
  - `name` matches the folder name and uses lowercase letters, digits, and hyphens;
  - `description` is 1–1024 characters;
  - `SKILL.md` is under 500 lines, with longer detail moved to `references/`;
  - all relative links resolve.
- [ ] **AC3: Validator is tested.** Given the validator script, when its unit tests run, then they cover a valid skill and each failure case listed in AC2, and all pass.
- [ ] **AC4: CI.** Given a PR, when CI runs, then a `lint-skills` job runs the validator and its tests, and fails the PR on any violation.
- [ ] **AC5: Safe by default.** Given any skill, then it has no `allowed-tools` that pre-approve broad shell access, does not run `npx` against remote packages, and contains no network-fetching install steps.
- [ ] **AC6: Attribution.** Given that content was adapted from third-party skills (e.g. TerminalSkills/skills, Apache-2.0), then each affected skill credits its sources and licenses in a `## Sources` section, and the repo includes any required license notices.
- [ ] **AC7: Discoverable.** Given AGENTS.md, then it lists the project skills with a one-line purpose each, so that agents other than Claude Code can find them.
- [ ] **AC8: Human review.** The human reads each skill and approves the PR.

## Out of scope

- A `vm-provider` skill (wait until `packages/vm-core` exists).
- Scaffolding the Electron app itself (separate story).
- Installing third-party skills as dependencies.

## Notes and risks

- **Prerequisite:** the GitHub repo is initialized and pushed, with `main` protected. If CI doesn't exist yet, this story adds the first workflow file (`.github/workflows/ci.yml` with the `lint-skills` job only).
- Validator language: proposed TypeScript run with Node (to match the stack), using Vitest for its tests. This may require a minimal root `package.json`.
- The skills must describe conventions that the scaffold story will then implement. If the scaffold story changes a convention, it updates the matching skill in the same PR (AGENTS.md §10.8).
- Starting points to adapt (review before copying): TerminalSkills/skills `electron` (security rules; Apache-2.0), DeveYou/electron-desktop-architecture-skill (structure; MIT), jwynia/agent-skills `electron-best-practices` (Playwright testing).
