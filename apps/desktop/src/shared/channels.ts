/**
 * IPC channel names. Dependency-free so the sandboxed preload can import it.
 * Payload schemas live in ./ipc-schemas.ts (main process only).
 */
export const IpcChannels = {
  appGetVersion: 'app:getVersion',
} as const;

export type IpcChannel = (typeof IpcChannels)[keyof typeof IpcChannels];

/** Origin the packaged UI is served from (custom protocol, see src/main/protocol.ts). */
export const APP_SCHEME = 'app';
export const APP_HOST = 'alice';
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
