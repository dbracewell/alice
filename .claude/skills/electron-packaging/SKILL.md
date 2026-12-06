---
name: electron-packaging
description: How ALICE is built, packaged, signed, notarized, released and auto-updated with electron-vite and electron-builder (ADR 0001). Use when editing electron.vite.config.mts, electron-builder config, entitlements, fuses, the macOS Swift VM helper bundling or signing, release or CI build workflows, installers (dmg, AppImage, deb, rpm, nsis), electron-updater, or code-signing secrets.
---

# Packaging and releasing ALICE

Decision: [ADR 0001](../../../docs/adr/0001-build-and-packaging-toolchain.md). We use **electron-vite** to build, **electron-builder** to package and sign, and **electron-updater** with GitHub Releases for updates. Don't introduce Electron Forge.

## Versions

- Pin exact versions in `apps/desktop/package.json`, and upgrade through dedicated PRs that pass the full CI `build` matrix.
- electron-builder **26.x** is the stable line. 27.x (in alpha as of 2026-12) moves the macOS signing options under `mac.sign`. Don't adopt it until it's stable, and then do so in its own PR that updates this skill.

## Build (electron-vite)

- One `electron.vite.config.mts` in `apps/desktop` (`.mts` because the package is CommonJS: sandboxed preloads must be CommonJS) with `main`, `preload` and `renderer` sections. Output goes to `out/` (`out/main`, `out/preload`, `out/renderer`), which is the input to packaging and E2E tests.
- Preload: `build.isolatedEntries: true` and `externalizeDeps: false`, so each sandboxed preload is a single bundle (`electron-security` §4).
- Native Node modules are externals in the main build and are listed in `asarUnpack`.

## Package (electron-builder)

Config lives in `apps/desktop/electron-builder.yml`. Baseline:

| Platform | Targets | Notes |
|---|---|---|
| macOS (arm64 first) | `dmg`, `zip` | The `zip` is required for macOS auto-update. Hardened Runtime on. Notarized. |
| Linux | `AppImage`, `deb`, `rpm` | Auto-update uses AppImage. Confirm deb/rpm update support before promising it. |
| Windows | `nsis` | Uses the Docker backend. The installer must explain the Docker Desktop requirement. |

Also required:
- `asar: true`. `files` is limited to `out/**` and production dependencies. No sources, tests, `.env` or fixtures.
- Fuses (table in `electron-security` §7): apply them in the electron-builder `afterPack` hook with `@electron/fuses`, or with electron-builder's built-in fuse option if the pinned version supports it. Turn on ASAR integrity validation.
- Every target has a smoke test that checks the artifact launches. Release fuses stay on, so this can't use Playwright (see `electron-testing`).

## macOS signing, notarization and the Swift VM helper

- Use a **Developer ID Application** certificate (not Mac App Store). Signing secrets come from CI: `CSC_LINK` and `CSC_KEY_PASSWORD`.
- Set `hardenedRuntime: true` and `notarize: true`. Notarization uses an App Store Connect API key: `APPLE_API_KEY` (the `.p8` key, written to a temp file from the secret; check the expected format against the pinned version's docs), `APPLE_API_KEY_ID`, `APPLE_API_ISSUER` and `APPLE_TEAM_ID`.
- The **Swift helper** (`packages/vm-apple`) drives Virtualization.framework, so **only the helper** holds `com.apple.security.virtualization`. The Electron app and its Chromium helpers do not.
- electron-builder applies one `entitlementsInherit` plist to **every** nested binary, so it can't give the helper its own entitlements. The plan, to be proven in the packaging story:
  1. Build the helper (`swift build -c release`, arm64 first) and sign it **in its own step** with hardened runtime, a timestamp, and `packages/vm-apple/helper.entitlements`.
  2. Bundle it with `extraFiles` / `extraResources`, and exclude it from re-signing (`signIgnore` on 26.x).
  3. Let electron-builder sign the app and notarize the whole bundle.
  4. Verify in CI with `codesign -d --entitlements - <helper>`, `codesign --verify --deep --strict <app>` and `spctl -a -vvv <app>`. The helper must show the virtualization entitlement and the app must not.
- Fallback, only if the plan fails and an ADR records it: put `com.apple.security.virtualization` in `entitlementsInherit`, which grants it to all nested helpers.
- Don't use `--deep` when signing. Sign inside-out.

## Windows and Linux signing

- Windows: the signing method (Azure Trusted Signing or an OV/EV certificate) is decided by ADR in the packaging story. Until then, Windows builds are unsigned and labelled so.
- Linux: packages are unsigned. Publish SHA-256 checksums with each release.

## Releases and auto-update

- PR builds: `electron-builder --publish never`, unsigned (`CSC_IDENTITY_AUTO_DISCOVERY=false`). Artifacts are uploaded to the workflow run only.
- Releases: pushing a SemVer tag `vX.Y.Z` triggers the release workflow. It runs in a GitHub **`release` environment with required human reviewers**, signs and notarizes, and uploads to a **draft** GitHub Release with `latest*.yml` update metadata.
- **Human sign-off:** a human reviews the draft release and publishes it. Agents never publish releases, push tags, or change the `release` environment.
- `electron-updater` uses the `github` provider. The app checks for updates on start and then periodically, asks the user before installing, and logs updates in the audit log.
- Signing secrets exist only in the `release` environment. Never put them in the repo, in PR workflows, or in logs.

## PR checklist

- [ ] Versions are pinned. No electron-builder 27 alpha.
- [ ] No sources, tests or secrets in `files`.
- [ ] Fuses are unchanged or stricter.
- [ ] Helper entitlements are verified (if macOS packaging changed).
- [ ] PR workflow still uses `--publish never` with no signing secrets.

## Sources

- electron-builder: https://www.electron.build (macOS configuration, notarization)
- electron-vite isolated build: https://electron-vite.org/guide/isolated-build
- Apple, Virtualization entitlement: https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.virtualization
- Electron fuses: https://www.electronjs.org/docs/latest/tutorial/fuses
- Packaging topics checklist adapted from TerminalSkills/skills `electron` skill (Apache-2.0), https://github.com/TerminalSkills/skills. See [THIRD_PARTY_NOTICES.md](../../../THIRD_PARTY_NOTICES.md).
