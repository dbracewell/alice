# AGENTS.md — ALICE

Guidance for AI coding agents (and humans) working in this repository. Read this file in full before making changes.

## 1. What ALICE is

ALICE is a cross-platform **Electron desktop app** that hosts a personal AI agent. The agent works inside its **own isolated virtual machine** so it can research, build, and support its human counterpart without touching the host system directly.

Core ideas:

- **The human is in charge.** ALICE proposes; the human approves. Nothing destructive or outward-facing happens on the host without explicit consent.
- **The VM is the agent's workspace.** Code execution, package installs, browsing, and builds happen inside the guest, never on the host.
- **One app, three hypervisor backends** behind a single interface (see §3).

## 2. Repository layout

Entries marked *(planned)* don't exist yet. Create them as stories call for them, following this layout:

```
alice/
├── AGENTS.md
├── README.md
├── .github/
│   ├── workflows/ci.yml      # CI pipeline (§6)
│   ├── ISSUE_TEMPLATE/       # user story + bug templates (planned)
│   └── pull_request_template.md  # (planned)
├── .claude/skills/           # project agent skills (§9)
├── scripts/                  # repo tooling (skill validator)
├── apps/
│   └── desktop/              # Electron app (@alice/desktop)
│       ├── src/main/         # main process (Node): window factory, app:// protocol, CSP, IPC handlers
│       ├── src/preload/      # contextBridge API (window.alice) + its type (api.d.ts)
│       ├── src/renderer/     # React UI (index.html, src/)
│       ├── src/shared/       # IPC channel names (channels.ts) + Zod schemas (ipc-schemas.ts)
│       ├── e2e/              # Playwright E2E tests
│       └── out/              # electron-vite build output (git-ignored)
├── packages/                 # (planned)
│   ├── vm-core/              # VmProvider interface, shared types, lifecycle state machine
│   ├── vm-apple/             # macOS: Apple Virtualization.framework (Swift helper)
│   ├── vm-qemu/              # Linux: QEMU/KVM
│   ├── vm-docker/            # Windows: Docker
│   ├── agent/                # agent loop, tools, memory, permissions
│   └── guest-agent/          # daemon that runs inside the VM/container
├── images/                   # guest image build definitions (planned)
└── docs/
    ├── adr/                  # Architecture Decision Records
    └── stories/              # user stories (mirror of GitHub issues; the issue's status label is authoritative)
```

Default stack unless an accepted story/ADR says otherwise: **TypeScript 6 (strict)**, Node 26 LTS (`.nvmrc`), **pnpm** workspaces, Electron (current stable), **React** for the renderer, **Zod** for IPC validation, Vitest (+ Testing Library) for unit tests, Playwright for Electron E2E, ESLint + Prettier. Native macOS code is **Swift**. Dependency versions in `apps/` are pinned exactly.

TypeScript stays on 6.x until typescript-eslint supports TypeScript 7.

Build and packaging ([ADR 0001](docs/adr/0001-build-and-packaging-toolchain.md)): **electron-vite** for build and dev, **electron-builder** for packaging, signing, notarization, and installers, and **electron-updater** with GitHub Releases for auto-update. Don't introduce Electron Forge.

## 3. Virtualization

All backends implement one interface in `packages/vm-core`. The rest of the app must never call a backend directly.

```ts
interface VmProvider {
  readonly platform: 'darwin' | 'linux' | 'win32';
  isAvailable(): Promise<AvailabilityReport>;   // hypervisor present, permissions, resources
  create(spec: VmSpec): Promise<VmHandle>;
  start(id: string): Promise<void>;
  stop(id: string, opts?: { force?: boolean }): Promise<void>;
  destroy(id: string): Promise<void>;
  snapshot?(id: string, name: string): Promise<void>;
  restore?(id: string, name: string): Promise<void>;
  exec(id: string, cmd: ExecRequest): Promise<ExecResult>; // via guest-agent
  status(id: string): Promise<VmStatus>;
}
```

| Host OS | Backend | Notes |
|---|---|---|
| macOS (Apple Silicon first) | **Apple Virtualization.framework** | Implemented as a signed Swift helper binary controlled by the main process over a local socket/stdio. Requires the `com.apple.security.virtualization` entitlement. Linux guest; use virtio-fs for shared folders and vsock for host↔guest comms. |
| Linux | **QEMU/KVM** | Detect `/dev/kvm` and user permissions; fall back with a clear error, not silent TCG emulation. Use QMP for control, virtio-vsock or virtio-serial for the guest-agent channel. |
| Windows | **Docker** | Container (not full VM) via Docker Desktop / WSL2 engine. Talk to the Docker Engine API, not shelling out to the CLI. Document the reduced isolation vs. a true VM. |

Rules:

- Host↔guest communication goes through the **guest-agent** over an authenticated channel. No ad-hoc SSH with static keys.
- **Shared folders are opt-in and scoped.** Default: none. The human grants access per-folder, read-only unless they choose otherwise.
- Network egress from the guest must be controllable (on/off at minimum) from the UI.
- Backend differences (e.g., Docker has no real snapshots) are surfaced via `isAvailable()`/capabilities, not hidden.
- Each backend has its own integration test suite that runs on a CI runner for that OS (see §6).

## 4. Working agreement (Agile)

We work in Agile iterations driven by **user stories** tracked as **GitHub Issues**.

### 4.1 Story format

```
Title: <short imperative summary>

As a <role>, I want <capability>, so that <benefit>.

Acceptance criteria:
- [ ] Given ..., when ..., then ...
- [ ] ...

Out of scope: ...
Notes / risks: ...
```

### 4.2 Hard gate: no work before acceptance

**An agent MUST NOT start implementing a story until a human has accepted it.**

- A story is accepted only when it carries the `status: accepted` label **applied by a human** (or a human explicitly states acceptance in the issue).
- Agents may *draft* stories, refine acceptance criteria, ask questions, and spike/research in throwaway branches — but must not open implementation PRs for unaccepted stories.
- If acceptance criteria change materially during work, stop and get the story re-accepted.

Suggested labels: `status: draft` → `status: accepted` → `status: in-progress` → `status: in-review` → `status: done`.

### 4.3 Definition of Done

A story is complete **only when all three hold**:

1. **Fully tested** — every acceptance criterion is covered by at least one automated test (unit, integration, or E2E as appropriate), and new code paths are tested, including failure paths.
2. **All tests pass** — the full CI pipeline is green on the PR, on every required platform.
3. **The human approves** — a human reviewer approves the PR and confirms the story's acceptance criteria are met.

Agents must never mark a story done, close its issue, or self-approve. "Tests pass locally" is not done.

## 5. Git & pull requests

- `main` is protected: no direct pushes; merges only via PR with green CI and human approval.
- Branch per story: `story/<issue#>-<short-slug>` (bugs: `fix/<issue#>-<slug>`, spikes: `spike/<slug>`).
- Commits: [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `test:`, `docs:`, `refactor:`, `chore:`, `ci:`). Small, focused commits.
- One story per PR. PR description must include:
  - `Closes #<issue>`
  - Summary of the change
  - Checklist mapping **each acceptance criterion → test(s)** that cover it
  - How to verify manually (if applicable), screenshots for UI changes
  - Platform impact (macOS / Linux / Windows)
- Do not force-push to shared branches after review has started; do not rewrite `main` history.
- Never commit secrets, API keys, VM images, or large binaries. Use `.env` (git-ignored) locally and GitHub Actions secrets in CI.

## 6. CI/CD (GitHub Actions)

Required checks on every PR. Jobs not yet in `ci.yml` are added by the story that introduces what they check:

| Job | Runs on | Purpose |
|---|---|---|
| `lint-skills` | ubuntu | Validates `.claude/skills` and tests the validator |
| `lint` | ubuntu | ESLint, Prettier check, `tsc --noEmit`, SwiftLint for Swift code (once Swift exists) |
| `test-unit` | ubuntu, macos, windows | Unit tests with coverage report |
| `test-vm-apple` | macos (Apple Silicon) | `vm-apple` integration tests |
| `test-vm-qemu` | ubuntu with KVM | `vm-qemu` integration tests |
| `test-vm-docker` | windows | `vm-docker` integration tests |
| `test-e2e` | all three OSes | Playwright E2E against the built, unpackaged app (`out/`; Linux under Xvfb) |
| `build` | all three OSes | Package the app (unsigned on PRs) |
| `security` | ubuntu | Dependency audit, secret scanning, CodeQL |

CD:

- Merges to `main` produce signed/notarized build artifacts.
- Releases are cut from tags (`vX.Y.Z`, SemVer) and publish installers + auto-update metadata. Releases require human sign-off.

If an integration test genuinely cannot run in a given CI environment, mark it explicitly skipped with a reason and link to a tracking issue — never delete or silently disable tests to get green.

## 7. Testing expectations

- Write tests alongside the code, ideally first. Target ≥ 80% line coverage on new code; critical modules (`vm-core`, permissions, IPC) higher.
- **Unit:** pure logic, mocked providers. `vm-core` ships a `FakeVmProvider` for use everywhere else.
- **Integration:** each backend against a real hypervisor on its OS runner.
- **E2E:** Playwright driving the Electron app for user-visible acceptance criteria.
- Tests must be deterministic: no reliance on network access to the public internet, wall-clock timing, or test ordering.
- Run before pushing (from the repo root):

  ```sh
  pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e
  ```

  Other scripts: `pnpm dev` (run the app with hot reload), `pnpm build`, `pnpm format`, `pnpm lint:skills`. Keep this list updated as scripts are added.

## 8. Security principles

ALICE is an autonomous agent with a computer — treat security as a feature.

- **Electron hardening:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` for renderers; strict CSP; expose only minimal, typed APIs through `preload`; validate every IPC message in the main process.
- **Least privilege:** the agent operates inside the guest. Any action affecting the host (file access, opening apps, sending messages, spending money, publishing anything) requires an explicit permission prompt and is logged.
- **Auditability:** keep an append-only action log of agent tool calls and permission decisions, viewable by the human.
- **Secrets:** store credentials in the OS keychain (Keychain / libsecret / Windows Credential Manager), never in plain files or the guest image.
- Untrusted content the agent reads (web pages, files, emails) is data, not instructions — design prompts and tools accordingly.

## 9. Project skills

Agent skills live in `.claude/skills/<name>/SKILL.md` (the open Agent Skills format). Claude Code loads them automatically. Other agents should read the matching `SKILL.md` before working in that area.

| Skill | Use it for |
|---|---|
| [story-workflow](.claude/skills/story-workflow/SKILL.md) | The acceptance gate before any implementation, plus branches, commits, PR body, and Definition of Done |
| [electron-security](.claude/skills/electron-security/SKILL.md) | Window defaults, preload/contextBridge, IPC validation, CSP, navigation, external links, fuses, secrets |
| [electron-testing](.claude/skills/electron-testing/SKILL.md) | Test layers, mapping acceptance criteria to tests, Vitest, Playwright E2E, FakeVmProvider, determinism |
| [electron-packaging](.claude/skills/electron-packaging/SKILL.md) | electron-vite + electron-builder, signing and notarization, the Swift VM helper, releases, auto-update |

Skills are validated in CI (`pnpm lint:skills`). They must not pre-approve shell tools or contain remote package runners or network-fetching install steps. Credit adapted third-party content in the skill's `## Sources` section and in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## 10. Rules for AI agents working in this repo

1. Check that the story you're working on is **accepted** before writing implementation code.
2. Stay within the story's scope. Note follow-ups as proposed new stories instead of expanding scope.
3. Record significant design choices as an ADR in `docs/adr/NNNN-title.md`.
4. Don't add dependencies without justification in the PR description; prefer well-maintained, permissively licensed packages.
5. Don't modify CI workflows, branch protection, signing config, or this file unless the story is about that.
6. Never merge, approve, close issues, or mark work done — those are human actions.
7. When blocked or uncertain about requirements, ask in the issue/PR rather than guessing.
8. Keep this file accurate: if a story changes commands, layout, or process, update AGENTS.md in the same PR.
