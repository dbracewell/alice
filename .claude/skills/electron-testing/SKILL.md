---
name: electron-testing
description: How to test ALICE. Use when writing or changing tests, adding a feature or fix that needs test coverage, mapping story acceptance criteria to tests, setting up Vitest or Playwright for the Electron app, testing IPC, preload or main-process code, using FakeVmProvider, writing VM backend integration tests, or debugging flaky or failing CI tests.
---

# Testing ALICE

A story is only done when every acceptance criterion is covered by an automated test and CI is green on every platform (AGENTS.md §4.3, §7). This skill explains how.

## Test layers

| Layer | Tool | What it covers | Where it runs |
|---|---|---|---|
| Unit | Vitest | Pure logic, IPC handler bodies, contract schemas, window-factory options, `vm-core` state machine. Uses `FakeVmProvider`. | ubuntu, macOS, windows |
| Renderer component | Vitest + DOM environment (Testing Library once the UI framework is chosen) | UI behaviour against a mocked `window.alice` | ubuntu |
| VM integration | Vitest, real hypervisor | One suite per backend: `vm-apple`, `vm-qemu`, `vm-docker` | The matching OS runner only |
| End-to-end | Playwright (`_electron`) | User-visible acceptance criteria through the real app, preload and IPC | All three OSes |

Write the test first, or with the code. Prefer the lowest layer that proves the criterion, but cover every user-visible criterion with at least one E2E test.

## Map acceptance criteria to tests

Prefix the test title with the criterion ID, so the PR checklist can point at it and `grep` can find it:

```ts
it('AC2: rejects vm:status from an untrusted origin', ...)
test('AC1: user can start the VM from the toolbar', ...)
```

Story PRs list `AC → test file:title` for every criterion (see the `story-workflow` skill).

## Unit tests (Vitest)

- Keep Electron out of the logic. Handlers validate and then delegate to plain functions, and those functions get the bulk of the tests.
- When a module must import `electron`, mock it with `vi.mock('electron', () => ({ ipcMain: { handle: vi.fn() }, app: { isPackaged: false } }))`. Don't start Electron in unit tests.
- Every IPC channel needs the four cases in [the electron-security IPC pattern](../electron-security/references/ipc-pattern.md#4-tests-required-per-channel).
- Coverage target is at least 80% of lines on new code, and higher for `vm-core`, permissions and IPC.

## FakeVmProvider

`packages/vm-core` ships a `FakeVmProvider` that implements `VmProvider`. Use it in all unit, component and E2E tests. Only backend integration suites touch real hypervisors.

- It's deterministic: state transitions happen when the test advances them, with no timers.
- Failures can be injected, for example `isAvailable()` reporting missing KVM, `start()` rejecting, or `exec()` timing out. Test the unhappy paths, not just the happy one.
- E2E selects it with an env var read by the main process, for example `ALICE_VM_PROVIDER=fake`. The scaffold story defines the exact name.

## End-to-end (Playwright)

```ts
import { _electron as electron, expect, test } from '@playwright/test';

test('AC1: shows the main window', async () => {
  const app = await electron.launch({
    args: ['out/main/index.js'],           // electron-vite output; run the build first
    env: { ...process.env, NODE_ENV: 'test', ALICE_VM_PROVIDER: 'fake', ALICE_USER_DATA: testDir },
  });
  const window = await app.firstWindow();
  await expect(window.getByRole('main')).toBeVisible();
  await app.close();
});
```

- Playwright's Electron support is **experimental** and needs Electron 21 or later. Pin the Playwright version.
- **Fuse conflict:** Playwright needs the `EnableNodeCliInspectArguments` fuse **on**, but release builds turn it **off** (see `electron-security` §7). PR E2E tests therefore run against the **unpackaged** build (`out/main/index.js`). Packaged-app smoke tests are handled in the packaging story. Never weaken release fuses to make tests pass.
- Give every test a fresh user-data directory: the main process reads `ALICE_USER_DATA` and calls `app.setPath('userData', …)`. No state is shared between tests.
- Stub native dialogs in the main process with `app.evaluate(({ dialog }) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }) })`.
- Use locators by role or label, and web-first assertions (`expect(...).toBeVisible()`). No `waitForTimeout`.
- On Linux CI, run under `xvfb-run`.
- Turn on traces and screenshots for failures (`trace: 'retain-on-failure'`) and upload them as CI artifacts.

## VM backend integration tests

- Each backend suite checks `isAvailable()` first. If the runner can't support it (no `/dev/kvm`, no Docker), the suite is **skipped with a reason and a tracking-issue link**. It never passes silently.
- Every test cleans up the VMs and containers it created, even on failure (`afterEach` destroys them by ID).
- Use the smallest test guest image, cached in CI. Never download images from unpinned URLs.

## Determinism rules

- No public internet in tests. Fake HTTP at the boundary.
- No wall-clock sleeps. Use fake timers, `expect.poll`, or Playwright auto-waiting.
- No dependence on test order, locale, timezone, or the developer's home directory.
- A flaky test is a bug: fix it or quarantine it with a linked issue. Never retry it into green without an issue.

## Commands

```sh
pnpm test                          # all Vitest suites
pnpm vitest run path/to/file       # one file
pnpm exec playwright test          # E2E (after the build)
pnpm lint:skills                   # validate project skills
```

Update this section when the scaffold story adds or renames scripts.

## Sources

- Playwright Electron API: https://playwright.dev/docs/api/class-electron
- Vitest: https://vitest.dev
- Electron automated testing: https://www.electronjs.org/docs/latest/tutorial/automated-testing
- Idea of a Playwright-centred testing section: jwynia/agent-skills `electron-best-practices`, https://github.com/jwynia/agent-skills (no text copied).
