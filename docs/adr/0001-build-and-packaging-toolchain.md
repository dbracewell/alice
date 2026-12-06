# ADR 0001: Build and packaging toolchain

- **Status:** Accepted
- **Date:** 2026-12-05
- **Deciders:** Project owner (human), with research by Claude

## Context

ALICE is an Electron app that must ship on macOS, Linux, and Windows. It needs:

- A TypeScript build for the main, preload, and renderer processes, with fast development reloads.
- Sandboxed renderers and preload scripts (`sandbox: true`, `contextIsolation: true`; see AGENTS.md §8).
- Signed, notarized installers on macOS, and installers for Linux (AppImage/deb/rpm) and Windows.
- A **separately signed Swift helper** bundled in the macOS app, with its own entitlements (`com.apple.security.virtualization`), to drive Apple's Virtualization framework.
- Auto-update from GitHub Releases, to fit our GitHub CI/CD.

Electron has no built-in packaging. Two separate decisions follow: what **builds** the code, and what **packages** it into installers.

## Options considered

| | electron-builder | Electron Forge | electron-vite |
|---|---|---|---|
| Role | Packaging, signing, installers, auto-update | Packaging, signing, installers, with the build done through plugins | Build tool and dev server only |
| npm downloads, 30 days to 2026-12-04 | 38.1M (`electron-updater`: 29.2M) | 5.5M (`@electron-forge/cli`); Vite plugin 1.7M | 11.0M |
| Latest release | 26.18.0 (2026-10-20) | 8.0.1 (2026-09-29) | 6.0.0 (2026-10-14) |
| Docs | electron.build: thorough reference | Official Electron tutorial recommends it; maintained by the Electron org | electron-vite.org: clear, slightly behind npm |
| Concerns | Third-party, not maintained by the Electron org | Vite plugin is **experimental**; minor releases may contain breaking changes | Covers the build only, so it needs a packager |

The options compared:

1. **Electron Forge + `@electron-forge/plugin-vite`**: one tool, first-party, official docs. Its Vite integration is still experimental, and signing a nested helper with different entitlements needs manual setup.
2. **electron-vite + electron-builder**: both tools are stable, widely used, and actively released. electron-builder has first-class support for extra resources, signing extra binaries, per-target entitlements, notarization, and `electron-updater`.
3. **Forge with webpack**: stable, but slower and more configuration-heavy than Vite. Not pursued.

## Decision

Use **electron-vite** to build the app and run development, and **electron-builder** to package, sign, notarize, and auto-update (with `electron-updater` publishing to GitHub Releases).

## Consequences

**Positive**

- Stable, heavily used tools; no experimental integration on the critical path.
- One electron-builder configuration produces macOS, Linux, and Windows artifacts.
- The Swift virtualization helper can be bundled with `extraResources` and signed with its own entitlements.
- electron-vite's isolated build mode supports sandboxed preload scripts.
- Auto-update fits the GitHub Releases flow in AGENTS.md §6.

**Negative / risks**

- Two tools to configure and upgrade instead of one.
- electron-builder is not maintained by the Electron org, so new Electron versions may land there later. Mitigation: pin versions, and let Dependabot/Renovate PRs pass the full CI `build` matrix before merging.
- Electron's official tutorials use Forge, so examples from those docs need translating.

**Follow-ups**

- Project skills (`.claude/skills/electron-packaging`, `electron-testing`) document this toolchain. See story [0001](../stories/0001-project-agent-skills.md).
- Revisit if Forge's Vite plugin leaves experimental status and our signing needs are met there.

## References

- Electron packaging tutorial: https://www.electronjs.org/docs/latest/tutorial/tutorial-packaging
- Forge Vite plugin: https://www.electronforge.io/config/plugins/vite
- electron-vite: https://electron-vite.org/guide/
- electron-builder: https://www.electron.build/
- npm stats: https://api.npmjs.org/downloads/point/last-month/{package}
