# IPC pattern

This is the shape every IPC channel follows. The live example is `app:getVersion` in `apps/desktop`. Back to [SKILL.md](../SKILL.md).

To add a channel, change these four files and add the tests in §5.

## 1. Channel name (`src/shared/channels.ts`, dependency-free)

```ts
export const IpcChannels = {
  appGetVersion: 'app:getVersion',
  vmStatus: 'vm:status', // new
} as const;
```

The sandboxed preload imports this file, so it must stay free of dependencies.

## 2. Schemas (`src/shared/ipc-schemas.ts`, Zod, main process only)

```ts
export const IpcSchemas = {
  [IpcChannels.appGetVersion]: { args: z.tuple([]), result: z.string().min(1) },
  [IpcChannels.vmStatus]: {
    args: z.tuple([z.object({ id: z.uuid() }).strict()]),
    result: z.object({ id: z.uuid(), state: z.enum(['stopped', 'starting', 'running', 'error']) }),
  },
} as const;
```

`args` is a **tuple** of the handler's arguments, so extra or missing arguments are rejected. Use `.strict()` objects so unknown keys are rejected too.

## 3. Handler (`src/main/ipc/<area>.ts`)

```ts
export function registerVmHandlers({ ipcMain, vm, allowedOrigins }: VmHandlerDeps): void {
  const channel = IpcChannels.vmStatus;
  const schema = IpcSchemas[channel];
  ipcMain.handle(channel, async (event, ...args: unknown[]): Promise<IpcResult<typeof channel>> => {
    assertTrustedSender(event, allowedOrigins); // 1. who is asking
    const [{ id }] = schema.args.parse(args); // 2. what they sent
    return schema.result.parse(await vm.status(id)); // 3. what we return
  });
}
```

- Take dependencies as parameters (`ipcMain`, services, `allowedOrigins`), so tests can pass fakes. Register in `src/main/index.ts`.
- `allowedOrigins` comes from `trustedOrigins()`: `app://alice`, plus the dev server only when unpackaged.
- Host-affecting work goes through the permission and audit layer, never directly.

## 4. Preload API (`src/preload/api.d.ts` + `src/preload/index.ts`)

```ts
// api.d.ts
export interface AliceApi {
  readonly app: { getVersion(): Promise<string> };
  readonly vm: { status(id: string): Promise<VmStatus> };
}

// index.ts
const api: AliceApi = {
  app: { getVersion: () => ipcRenderer.invoke(IpcChannels.appGetVersion) as Promise<string> },
  vm: { status: (id) => ipcRenderer.invoke(IpcChannels.vmStatus, { id }) as Promise<VmStatus> },
};
contextBridge.exposeInMainWorld('alice', api);
```

Put shared result types (such as `VmStatus`) in a dependency-free file under `src/shared/`, so the preload and renderer can import them.

## 5. Tests required per channel

| Case | Where | Expectation |
|---|---|---|
| Trusted sender, valid input | unit | Delegates and returns the result |
| Untrusted origin; missing `senderFrame` | unit | Rejects; the delegate is not called |
| Malformed input (wrong type, extra argument, unknown key, oversized string) | unit | Throws `ZodError`; the delegate is not called |
| Delegate returns an invalid result or throws | unit | Rejects without leaking secrets or host paths |
| Preload shape | E2E | `Object.keys(window.alice…)` matches the API exactly (update the AC6 test) |

See `src/main/ipc/app.test.ts` and `e2e/app.spec.ts` for the live versions.
