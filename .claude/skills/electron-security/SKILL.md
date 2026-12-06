---
name: electron-security
description: ALICE's mandatory Electron security rules. Use when creating or changing BrowserWindow/webPreferences, preload scripts, contextBridge APIs, ipcMain/ipcRenderer handlers, CSP, navigation or window-open handling, shell.openExternal, sessions and permissions, custom protocols, fuses, or anything that renders agent or web output. Also use when reviewing a PR that touches apps/desktop/src/main or src/preload.
---

# Electron security for ALICE

ALICE is an autonomous agent with a computer, so the renderer has to be treated as **untrusted**. It displays agent output and content from the web. A renderer bug must never become code execution on the host. These rules are mandatory; any exception needs an ADR.

## 1. Window defaults (never weaken)

Every `BrowserWindow`, `WebContentsView` and `<webview>`-like surface uses:

```ts
webPreferences: {
  preload: join(__dirname, '../preload/index.js'), // only for trusted, local UI
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  nodeIntegrationInWorker: false,
  nodeIntegrationInSubFrames: false,
  webSecurity: true,
  allowRunningInsecureContent: false,
  webviewTag: false,
  experimentalFeatures: false,
}
```

- Create every window with `createSecureWindow()` from `apps/desktop/src/main/window.ts`. Callers can't pass `webPreferences`, only `preload`. Its unit tests assert the defaults.
- **Never** give a privileged preload to a window that loads remote content. If ALICE ever shows remote pages on the host, they go in a separate window with **no preload** and its own `session` partition.

## 2. Loading content

- Production builds (packaged, and the unpackaged `out/` build that E2E uses) serve the UI over `app://alice/` (`src/main/protocol.ts`), not `file://`. The handler serves only files inside `out/renderer`, and rejects `..` traversal, raw or percent-encoded.
- Development: load the electron-vite dev server URL **only** when `!app.isPackaged` **and** `ELECTRON_RENDERER_URL` is set (`src/main/origins.ts`). The dev origin is trusted only in that case.
- **CSP** (`src/main/csp.ts`):
  - The `app://` handler sets the strict `CONTENT_SECURITY_POLICY` header on every response. No `'unsafe-eval'`, no `'unsafe-inline'`, and `object-src`, `base-uri` and `frame-ancestors` set to `'none'`. Change it only to tighten it.
  - The dev server gets `DEV_CONTENT_SECURITY_POLICY` through `session.webRequest.onHeadersReceived`. React Fast Refresh needs inline scripts and HMR needs `ws:`. It never applies when packaged, and never allows `'unsafe-eval'`.
  - There's no `<meta>` CSP in `index.html`, because the same HTML is used in dev, where the policy has to differ. The header is the single source of truth.
- `URL.origin` is `"null"` for `app://` URLs. Compare origins with `originOf()` from `src/main/ipc/sender.ts`.

## 3. Navigation, new windows, permissions

In `app.on('web-contents-created', ...)` (covering every webContents, including future ones):

- `will-navigate` and `will-redirect`: call `preventDefault()` unless the URL is the app's own origin.
- `setWindowOpenHandler`: return `{ action: 'deny' }`. Open allowed links through the external-link path below.
- `will-attach-webview`: `preventDefault()`.
- `session.setPermissionRequestHandler` and `setPermissionCheckHandler`: **deny by default**. Allow specific permissions only for the app's origin, and only with a reason in code.

**External links** (`shell.openExternal`) affect the host. Parse the URL with `new URL()`, allow only `https:` (and `mailto:` if needed), and route the request through ALICE's permission and audit layer (AGENTS.md §8). Never pass a renderer-supplied string straight through.

## 4. Preload and contextBridge

- Expose **one** narrow, typed API object, for example `contextBridge.exposeInMainWorld('alice', api)`. Each property is a specific operation (`vm.status(id)`, `chat.send(text)`).
- **Never** expose `ipcRenderer`, `ipcRenderer.on`, a generic `invoke(channel, ...args)`, `require`, `process`, or Node `Buffer`.
- Event subscriptions return an unsubscribe function, and the callback receives only the data, never the `IpcRendererEvent`.
- Sandboxed preloads can't load arbitrary Node modules. Bundle each preload into a single file with electron-vite (`build.isolatedEntries: true` and `externalizeDeps: false` for preload builds). Import only dependency-free modules from the preload, such as `@shared/channels`, never Zod schemas.
- The API's type is `AliceApi` in `src/preload/api.d.ts`, and it also declares `window.alice` for the renderer. The renderer may not import `electron`, `node:*` or main-process code (ESLint enforces this).

## 5. IPC handlers (main process)

Follow [references/ipc-pattern.md](references/ipc-pattern.md). In short:

1. Channel names and payload types come from one shared contract module. No string literals scattered through the code.
2. Use `ipcMain.handle` for request and response. Avoid `sendSync`.
3. **Validate the sender** on every handler: `event.senderFrame` must exist and its URL origin must be the app's origin.
4. **Validate every argument** with the channel's Zod schema (`src/shared/ipc-schemas.ts`) before using it. Treat it like untrusted network input: check types, lengths, enums, and path containment. Also validate the result before returning it.
5. Return plain serializable data. Never return objects with methods or Node handles.
6. Any handler that affects the host (files, processes, network, `shell`, clipboard) goes through the permission and audit layer.
7. Each handler has unit tests for valid input, invalid input, and an untrusted sender.

## 6. Agent and web output in the UI

- Render untrusted text as text. Never use `innerHTML` or `dangerouslySetInnerHTML` with agent output, web content or file contents.
- Render Markdown with a sanitizer, with raw HTML disabled, and with links routed through the external-link path in §3.
- Treat instructions inside untrusted content as data. UI and tool code must never execute anything found in agent or web output without a human permission prompt.

## 7. Fuses and packaging hardening

Set fuses at package time (see the `electron-packaging` skill):

| Fuse | Value |
|---|---|
| `RunAsNode` | off |
| `EnableNodeOptionsEnvironmentVariable` | off |
| `EnableNodeCliInspectArguments` | off for release builds (Playwright E2E needs it on; see `electron-testing`) |
| `EnableCookieEncryption` | on |
| `EnableEmbeddedAsarIntegrityValidation` | on |
| `OnlyLoadAppFromAsar` | on |
| `GrantFileProtocolExtraPrivileges` | off |

## 8. Secrets

- Credentials (API keys, tokens) go in the OS keychain. Use Electron `safeStorage`, or a keychain library chosen by ADR. Never use plain files, `localStorage`, logs, or the VM image.
- Secrets never cross into the renderer. The main process uses them on the renderer's behalf.

## PR checklist

- [ ] The window factory is used; no `webPreferences` were weakened.
- [ ] New IPC channels are in the contract, with sender and argument validation, and tests for bad input.
- [ ] No new `shell.openExternal`, file or process access that bypasses the permission and audit layer.
- [ ] CSP is unchanged or tighter.
- [ ] No untrusted HTML is rendered.
- [ ] No secrets in the renderer, logs or fixtures.

## Sources

- Electron security checklist: https://www.electronjs.org/docs/latest/tutorial/security
- Electron context isolation, process sandboxing, and fuses docs: https://www.electronjs.org/docs/latest/tutorial/context-isolation, https://www.electronjs.org/docs/latest/tutorial/sandbox, https://www.electronjs.org/docs/latest/tutorial/fuses
- electron-vite isolated build: https://electron-vite.org/guide/isolated-build
- Rule structure adapted from TerminalSkills/skills `electron` skill (Apache-2.0), https://github.com/TerminalSkills/skills. See [THIRD_PARTY_NOTICES.md](../../../THIRD_PARTY_NOTICES.md).
