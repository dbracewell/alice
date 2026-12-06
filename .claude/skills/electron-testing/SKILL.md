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
| Renderer component | Vitest (jsdom) + Testing Library | React components with a mocked `AliceApi` passed as a prop | ubuntu, macOS, windows |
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
- Prefer passing Electron objects in as small interfaces (see `HardenableContents`, `PermissionSession` and `AppHandlerDeps` in `src/main`), so tests use plain fakes. When a module must import `electron`, mock it with `vi.mock('electron', …)` before importing the module (see `window.test.ts`). Don't start Electron in unit tests.
- Vitest projects in `apps/desktop/vitest.config.mts`: `main` (node, `src/main` + `src/shared`) and `renderer` (jsdom, `src/renderer`). `pnpm test` enforces 80% coverage. Entry points (`src/main/index.ts`, `src/renderer/src/main.tsx`) are wiring only, so E2E covers them and they're excluded from coverage.
- Components take their API as a prop (`<App api={window.alice} />`), so tests can pass a fake.
- Every IPC channel needs the four cases in [the electron-security IPC pattern](../electron-security/references/ipc-pattern.md#4-tests-required-per-channel).
- Coverage target is at least 80% of lines on new code, and higher for `vm-core`, permissions and IPC.

## FakeVmProvider

`packages/vm-core` ships a `FakeVmProvider` that implements `VmProvider`. Use it in all unit, component and E2E tests. Only backend integration suites touch real hypervisors.

- It's deterministic: state transitions happen when the test advances them, with no timers.
- Failures can be injected, for example `isAvailable()` reporting missing KVM, `start()` rejecting, or `exec()` timing out. Test the unhappy paths, not just the happy one.
- E2E selects it with an env var read by the main process, for example `ALICE_VM_PROVIDER=fake`. The story that adds `vm-core` defines the exact name and adds it to the `electronApp` fixture.

## End-to-end (Playwright)

E2E tests live in `apps/desktop/e2e/`. Use the fixtures in `e2e/fixtures.ts`, not raw `electron.launch`:

| Fixture | What it gives you |
|---|---|
| `electronApp` | The app, launched from `apps/desktop` (so `app.getVersion()` reads its `package.json`) with a fresh `ALICE_USER_DATA` profile. `ELECTRON_RENDERER_URL` and `ELECTRON_RUN_AS_NODE` are removed from the environment. A trace is saved when a test fails. |
| `mainWindow` | The first window, after `domcontentloaded`. It's called `mainWindow`, not `window`, so it doesn't shadow the browser's `window` inside `evaluate` callbacks. |
| `userDataDir` | The temporary profile directory, deleted afterwards. |
| `tripwire` | A local HTTP server that records requests. Use it to prove that navigation or `window.open` is blocked. |

```ts
import { expect, test } from './fixtures';

test('AC1: shows the main window', async ({ electronApp, mainWindow }) => {
  await expect(mainWindow.getByRole('heading', { name: 'ALICE' })).toBeVisible();
  expect(electronApp.windows()).toHaveLength(1);
});
```

- Run with `pnpm test:e2e`, which builds first. E2E runs against the **unpackaged** build in `out/`, loaded over `app://alice` exactly as in production.
- Playwright's Electron support is **experimental** and needs Electron 21 or later. Pin the Playwright version.
- **Fuse conflict:** Playwright needs the `EnableNodeCliInspectArguments` fuse **on**, but release builds turn it **off** (`electron-security` §7). So packaged apps are covered by a launch smoke test in the packaging story, not by Playwright. Never weaken release fuses to make tests pass.
- **`evaluate()` bypasses the CSP eval check.** To test the CSP, trigger string-to-code from page code (for example `setTimeout('code', 0)`) and listen for `securitypolicyviolation` events (see `e2e/app.spec.ts`).
- **Blocked navigations look pending forever** to Playwright's `Page`. After a blocked navigation, read the URL from the main process (`webContents.getURL()`) instead of using page locators.
- **Proving something does *not* happen** is the only allowed bounded wait: point it at the `tripwire` server, wait briefly (`waitForURL` / `waitForEvent` that must time out), and assert that the tripwire recorded no requests. Check that such tests really fail when the protection is removed.
- Read main-process state with `electronApp.evaluate(({ app, BrowserWindow }) => …)`. Stub native dialogs the same way, for example `dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })`.
- Use locators by role or label, and web-first assertions (`expect(...).toBeVisible()`, `expect.poll`). No `waitForTimeout`.
- **Linux CI:** run under `xvfb-run -a`, and allow the Chromium sandbox with `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0` (Ubuntu 24.04+). Never use `--no-sandbox`.
- On failure, CI uploads `apps/desktop/test-results/` (traces) and `playwright-report/`.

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

From the repo root:

```sh
pnpm test                                              # all Vitest suites (+ coverage for apps/desktop)
pnpm test:e2e                                          # build, then Playwright E2E
pnpm --filter @alice/desktop exec vitest run src/main/protocol.test.ts   # one file
pnpm --filter @alice/desktop exec playwright test -g "AC5"              # E2E by title
pnpm lint:skills                                       # validate project skills
```

Update this section when scripts are added or renamed.

## Sources

- Playwright Electron API: https://playwright.dev/docs/api/class-electron
- Vitest: https://vitest.dev
- Electron automated testing: https://www.electronjs.org/docs/latest/tutorial/automated-testing
- Idea of a Playwright-centred testing section: jwynia/agent-skills `electron-best-practices`, https://github.com/jwynia/agent-skills (no text copied).
