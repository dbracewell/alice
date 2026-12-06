# IPC pattern

This is the reference shape for a typed, validated IPC channel. Back to [SKILL.md](../SKILL.md).

The schema library below is **Zod**, the proposed default. Adding it is a dependency decision, so justify it in the PR that first introduces it (AGENTS.md §10.4). Any validator with equivalent guarantees is acceptable.

## 1. Contract (shared, no Electron imports)

```ts
// packages/agent/src/ipc/contract.ts  (or apps/desktop/src/shared/ipc.ts)
import { z } from 'zod';

export const VmStatusRequest = z.object({ id: z.string().uuid() });
export type VmStatusRequest = z.infer<typeof VmStatusRequest>;

export type VmStatus = { id: string; state: 'stopped' | 'starting' | 'running' | 'error' };

export const Channels = {
  vmStatus: 'vm:status',
} as const;
```

## 2. Main-process handler

```ts
// apps/desktop/src/main/ipc/vm.ts
import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import { Channels, VmStatusRequest, type VmStatus } from '../../shared/ipc';

const APP_ORIGIN = 'app://alice';

export function assertTrustedSender(event: IpcMainInvokeEvent): void {
  const url = event.senderFrame?.url;
  if (!url) throw new Error('IPC rejected: no sender frame');
  const origin = new URL(url).origin;
  const devOrigin = process.env['ELECTRON_RENDERER_URL'] && new URL(process.env['ELECTRON_RENDERER_URL']).origin;
  if (origin !== APP_ORIGIN && origin !== devOrigin) {
    throw new Error(`IPC rejected: untrusted origin ${origin}`);
  }
}

export function registerVmHandlers(vm: { status(id: string): Promise<VmStatus> }): void {
  ipcMain.handle(Channels.vmStatus, async (event, raw: unknown): Promise<VmStatus> => {
    assertTrustedSender(event);
    const { id } = VmStatusRequest.parse(raw); // throws on bad input
    return vm.status(id);
  });
}
```

Notes:
- Accept the dev-server origin only when `!app.isPackaged`. In the real code, put that check in the same place as `assertTrustedSender`.
- Keep handlers thin: validate, then delegate to a plain, testable function that has no Electron imports.

## 3. Preload

```ts
// apps/desktop/src/preload/index.ts
import { contextBridge, ipcRenderer } from 'electron';
import { Channels, type VmStatus } from '../shared/ipc';

const api = {
  vm: {
    status: (id: string): Promise<VmStatus> => ipcRenderer.invoke(Channels.vmStatus, { id }),
  },
} as const;

contextBridge.exposeInMainWorld('alice', api);
export type AliceApi = typeof api;
```

The renderer declares `window.alice: AliceApi` in a `.d.ts` file. It never imports `electron`.

## 4. Tests required per channel

| Case | Expectation |
|---|---|
| Valid sender and valid input | Delegates and returns the result |
| Valid sender and malformed input (wrong type, extra fields, oversized strings) | Rejects; the delegate is not called |
| Untrusted origin / missing `senderFrame` | Rejects; the delegate is not called |
| Delegate throws | The error propagates without leaking secrets or stack traces with host paths to the renderer |

Unit-test `assertTrustedSender` and the handler body with a fake `IpcMainInvokeEvent`. Cover the preload with E2E tests.
